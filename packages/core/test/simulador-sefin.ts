// Simulador da SEFIN Nacional para testes: HTTPS com mTLS, guarda as notas em
// memória e permite injetar falhas de rede. Imita as variações de caixa da API
// real ("Codigo", "idDPS").
import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { compactar, descompactar } from '../src/sefin/index.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
export const caTeste = readFileSync(join(fixtures, 'ca.crt'));

/**
 * reset-antes: corta a conexão sem processar. reset-depois: processa e corta.
 * 503 / 503-depois: idem, respondendo 503. lento: processa e demora a responder.
 * gigante / gigante-sem-tamanho: processa e responde 2 MB (com e sem Content-Length).
 */
export type Falha = 'reset-antes' | 'reset-depois' | '503' | '503-depois' | 'lento' | 'gigante' | 'gigante-sem-tamanho';

interface Nota {
  idDps: string;
  chave: string;
  xml: string;
}

export interface Simulador {
  url: string;
  /** "MÉTODO /caminho" de cada requisição recebida, em ordem. */
  chamadas: string[];
  /** Handshakes TLS completos (para conferir o reaproveitamento de conexão). */
  conexoes: number;
  notas: Map<string, Nota>;
  /** Agenda falhas para as próximas requisições que casarem com a rota. */
  falhar(rota: string, ...falhas: Falha[]): void;
  /** Adultera a resposta do POST /nfse (testes de defesa do cliente). */
  adulterar?: ((resposta: { chaveAcesso: string; xml: string }) => { chaveAcesso: string; xml: string }) | undefined;
  /** Rejeição de regra: devolve erros para recusar a DPS. */
  regra?: ((dpsXml: string) => { Codigo: string; Descricao: string }[] | undefined) | undefined;
  fechar(): Promise<void>;
}

function chaveFalsa(idDps: string, n: number): string {
  // 50 posições, no formato do leiaute: município (7), ambiente gerador (1),
  // tipo de inscrição (1), inscrição (14), número (13), AAMM (4), 5 dígitos,
  // código (4) e DV (1). O DV aqui não é calculado.
  return idDps.slice(3, 10) + '2' + idDps.slice(10, 25) + String(n).padStart(13, '0') + '2612' + '00000' + 'SIMU' + '0';
}

export async function iniciarSimulador(): Promise<Simulador> {
  const notas = new Map<string, Nota>(); // por chave
  const porDps = new Map<string, string>(); // idDps -> chave
  const eventos = new Map<string, string>();
  const agendadas: { rota: string; falha: Falha }[] = [];
  let seq = 0;

  const sim: Simulador = {
    url: '',
    chamadas: [],
    conexoes: 0,
    notas,
    falhar(rota, ...falhas) {
      for (const falha of falhas) agendadas.push({ rota, falha });
    },
    fechar: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };

  function json(res: ServerResponse, status: number, corpo?: unknown) {
    const dados = corpo === undefined ? '' : JSON.stringify(corpo);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(dados) });
    res.end(dados);
  }
  const base = () => ({ tipoAmbiente: 2, versaoAplicativo: 'simulador', dataHoraProcessamento: new Date().toISOString() });

  async function lerCorpo(req: IncomingMessage): Promise<Record<string, string>> {
    const partes: Buffer[] = [];
    for await (const p of req) partes.push(p as Buffer);
    return partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {};
  }

  function processarDps(dps: string): { status: number; corpo: unknown } {
    const idDps = /<infDPS\b[^>]*\bId="(DPS\d{42})"/.exec(dps)?.[1];
    if (!idDps) return { status: 400, corpo: { ...base(), erros: [{ Codigo: 'E1235', Descricao: 'Falha no schema XML' }] } };
    if (porDps.has(idDps)) {
      return {
        status: 400,
        corpo: { ...base(), idDPS: idDps, erros: [{ Codigo: 'E0014', Descricao: 'Conjunto de Série, Número, Código do Município Emissor e CNPJ/CPF informado nesta DPS já existe' }] },
      };
    }
    const recusa = sim.regra?.(dps);
    if (recusa?.length) return { status: 400, corpo: { ...base(), idDPS: idDps, erros: recusa } };
    const chave = chaveFalsa(idDps, ++seq);
    const dpsSemDecl = dps.replace(/^<\?xml[^>]*\?>/, '');
    const xml = `<?xml version="1.0" encoding="utf-8"?><NFSe versao="1.02" xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${chave}"><nNFSe>${seq}</nNFSe>${dpsSemDecl}</infNFSe></NFSe>`;
    notas.set(chave, { idDps, chave, xml });
    porDps.set(idDps, chave);
    // Como a real: o campo "idDps" traz o Id da NFS-e.
    const resp = sim.adulterar ? sim.adulterar({ chaveAcesso: chave, xml }) : { chaveAcesso: chave, xml };
    return { status: 201, corpo: { ...base(), idDps: `NFS${chave}`, chaveAcesso: resp.chaveAcesso, nfseXmlGZipB64: compactar(resp.xml), alertas: [] } };
  }

  async function rotear(req: IncomingMessage, res: ServerResponse, falha: Falha | undefined) {
    const url = new URL(req.url ?? '/', 'https://localhost');
    const p = url.pathname.split('/').filter(Boolean);
    let r: { status: number; corpo?: unknown };

    // O corpo é lido antes de falhar, para o cliente ver o pedido como enviado.
    const corpo = req.method === 'POST' ? await lerCorpo(req) : {};
    if (falha === 'reset-antes') return req.socket.destroy();
    if (falha === '503') return json(res, 503, { erro: 'indisponível' });

    if (req.method === 'POST' && p.length === 1 && p[0] === 'nfse') {
      r = processarDps(descompactar(corpo.dpsXmlGZipB64 ?? ''));
    } else if ((req.method === 'GET' || req.method === 'HEAD') && p[0] === 'dps' && p.length === 2) {
      // Como a real: só os 42 dígitos, sem o prefixo "DPS".
      const chave = /^\d{42}$/.test(p[1]!) ? porDps.get(`DPS${p[1]}`) : undefined;
      r = !/^\d{42}$/.test(p[1]!)
        ? { status: 400, corpo: { ...base(), erro: { codigo: 'E2400', descricao: 'Identificador mal formado. O ID da DPS deve conter 42 números.' } } }
        : chave
        ? { status: 200, corpo: { ...base(), idDps: `DPS${p[1]}`, chaveAcesso: chave } }
        : { status: 404, corpo: { ...base(), erro: { codigo: 'E404', descricao: 'DPS não encontrada' } } };
      if (req.method === 'HEAD') r = { status: r.status };
    } else if (req.method === 'GET' && p[0] === 'nfse' && p.length === 2) {
      const n = notas.get(p[1]!);
      r = n
        ? { status: 200, corpo: { ...base(), chaveAcesso: n.chave, nfseXmlGZipB64: compactar(n.xml) } }
        : { status: 404, corpo: { ...base(), erro: { codigo: 'E404', descricao: 'Chave de acesso não encontrada.' } } };
    } else if (req.method === 'POST' && p[0] === 'nfse' && p[2] === 'eventos' && p.length === 3) {
      const ped = descompactar(corpo.pedidoRegistroEventoXmlGZipB64 ?? '');
      const tipo = /<e(\d{6})>/.exec(ped)?.[1];
      const k = `${p[1]}/${tipo}/1`;
      if (!notas.has(p[1]!)) r = { status: 400, corpo: { ...base(), erro: { codigo: 'E0840', descricao: 'NFS-e inexistente' } } };
      else if (eventos.has(k)) r = { status: 400, corpo: { ...base(), erro: { Codigo: 'E0840', Descricao: 'Evento já registrado' } } };
      else {
        const xml = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infEvento Id="EVT${p[1]}${tipo}001">${ped.replace(/^<\?xml[^>]*\?>/, '')}</infEvento></evento>`;
        eventos.set(k, xml);
        r = { status: 201, corpo: { ...base(), eventoXmlGZipB64: compactar(xml) } };
      }
    } else if (req.method === 'GET' && p[0] === 'nfse' && p[2] === 'eventos' && p.length === 5) {
      const xml = eventos.get(`${p[1]}/${p[3]}/${p[4]}`);
      // Como a real (não o Swagger): lista "eventos", gzip em base64 duas vezes, 404 sem corpo de erro.
      r = xml
        ? {
            status: 200,
            corpo: {
              ...base(),
              eventos: [
                {
                  chaveAcesso: p[1],
                  tipoEvento: Number(p[3]),
                  numeroPedidoRegistroEvento: Number(p[4]),
                  dataHoraRecebimento: '2026-12-21T18:38:01.34',
                  arquivoXml: Buffer.from(compactar(xml)).toString('base64'),
                },
              ],
            },
          }
        : { status: 404, corpo: base() };
    } else {
      r = { status: 404, corpo: { erro: 'rota inexistente' } };
    }

    if (falha === 'reset-depois') return req.socket.destroy();
    if (falha === '503-depois') return json(res, 503, { erro: 'indisponível' });
    if (falha === 'lento') await esperar(1500);
    if (falha === 'gigante' || falha === 'gigante-sem-tamanho') {
      // 2 MB de corpo; sem Content-Length, o cliente só descobre lendo.
      const lixo = Buffer.alloc(2 * 1024 * 1024, 0x20);
      res.writeHead(200, falha === 'gigante' ? { 'Content-Type': 'application/json', 'Content-Length': lixo.length } : { 'Content-Type': 'application/json' });
      return void res.end(lixo);
    }
    json(res, r.status, r.corpo);
  }

  const server: Server = createServer(
    {
      key: readFileSync(join(fixtures, 'servidor.key')),
      cert: readFileSync(join(fixtures, 'servidor.crt')),
      ca: caTeste,
      requestCert: true,
      rejectUnauthorized: true, // como a SEFIN: sem certificado de cliente, sem conversa
    },
    (req, res) => {
      const rota = `${req.method} ${new URL(req.url ?? '/', 'https://localhost').pathname}`;
      sim.chamadas.push(rota);
      if (!(req.socket as TLSSocket).getPeerCertificate().subject) return json(res, 401, { erro: 'sem certificado' });
      const i = agendadas.findIndex((a) => rota === a.rota || rota.startsWith(a.rota + '/'));
      const falha = i >= 0 ? agendadas.splice(i, 1)[0]!.falha : undefined;
      rotear(req, res, falha).catch((e: unknown) => json(res, 500, { erro: String(e) }));
    },
  );
  server.on('secureConnection', () => sim.conexoes++);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  sim.url = `https://localhost:${(server.address() as AddressInfo).port}`;
  return sim;
}
