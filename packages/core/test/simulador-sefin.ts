// Simulador da SEFIN Nacional e do ADN para testes: HTTPS com mTLS, guarda as
// notas em memória e permite injetar falhas de rede. Imita as variações de caixa
// da API real ("Codigo", "idDPS"). As rotas do ADN ficam em /contribuintes e
// /parametrizacao; cada nota e evento recebido entra na fila de distribuição.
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

/** Documento na fila de distribuição do ADN. */
export interface Distribuido {
  NSU: number;
  ChaveAcesso: string;
  TipoDocumento: string;
  TipoEvento?: string;
  ArquivoXml: string;
  DataHoraGeracao: string;
}

export interface Simulador {
  url: string;
  /** "MÉTODO /caminho" de cada requisição recebida, em ordem. */
  chamadas: string[];
  /** Handshakes TLS completos (para conferir o reaproveitamento de conexão). */
  conexoes: number;
  notas: Map<string, Nota>;
  /** Fila de distribuição do ADN, em ordem de NSU (pode ser editada nos testes). */
  distribuidos: Distribuido[];
  /** Tamanho máximo do lote do ADN. */
  loteAdn: number;
  /** Força o LoteDFe da próxima distribuição (testes de defesa do cliente). */
  loteForcado?: Distribuido[] | undefined;
  /** Agenda falhas para as próximas requisições que casarem com a rota. */
  falhar(rota: string, ...falhas: Falha[]): void;
  /** Adultera a resposta do POST /nfse (testes de defesa do cliente). */
  adulterar?: ((resposta: { chaveAcesso: string; xml: string }) => { chaveAcesso: string; xml: string }) | undefined;
  /** Adultera o XML de evento devolvido no registro e na consulta de eventos. */
  adulterarEvento?: ((eventoXml: string) => string) | undefined;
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
    distribuidos: [],
    loteAdn: 50,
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

  const cancelada = (chave: string) => eventos.has(`${chave}/101101/1`) || eventos.has(`${chave}/105102/1`);

  function processarDps(dps: string): { status: number; corpo?: unknown } {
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
    // Substituição, como a real: a original precisa existir e não estar cancelada.
    const subst = /<subst><chSubstda>([0-9A-Z]{50})<\/chSubstda><cMotivo>(\d+)<\/cMotivo>(?:<xMotivo>([^<]*)<\/xMotivo>)?/.exec(dps);
    if (subst && !notas.has(subst[1]!))
      return { status: 400, corpo: { ...base(), idDPS: idDps, erros: [{ Codigo: 'E0044', Descricao: 'NFS-e não existe na base de dados do autorizador de NFS-e nacional. Informe uma chave de NFS-e existente.' }] } };
    if (subst && cancelada(subst[1]!))
      return { status: 400, corpo: { ...base(), idDPS: idDps, erros: [{ Codigo: 'E0046', Descricao: 'Uma NFS-e cancelada não pode ser substituída. Informe uma chave de NFS-e não cancelada anteriormente.' }] } };
    const chave = chaveFalsa(idDps, ++seq);
    const dpsSemDecl = dps.replace(/^<\?xml[^>]*\?>/, '');
    const xml = `<?xml version="1.0" encoding="utf-8"?><NFSe versao="1.02" xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${chave}"><nNFSe>${seq}</nNFSe>${dpsSemDecl}</infNFSe></NFSe>`;
    notas.set(chave, { idDps, chave, xml });
    porDps.set(idDps, chave);
    distribuir(chave, 'NFSE', xml);
    if (subst) {
      // A SEFIN registra sozinha o cancelamento por substituição na original.
      const [, orig, cMotivo, xMotivo] = subst;
      const ped =
        `<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infPedReg Id="PRE${orig}105102"><tpAmb>2</tpAmb>` +
        `<verAplic>ApiDps_v0.0.1</verAplic><chNFSe>${orig}</chNFSe><e105102><xDesc>Cancelamento de NFS-e por Substituição</xDesc>` +
        `<cMotivo>${cMotivo}</cMotivo>${xMotivo ? `<xMotivo>${xMotivo}</xMotivo>` : ''}<chSubstituta>${chave}</chSubstituta></e105102></infPedReg>` +
        `<Signature><SignatureValue>c2lt</SignatureValue></Signature></pedRegEvento>`;
      const ev = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infEvento Id="EVT${orig}105102001">${ped}</infEvento></evento>`;
      eventos.set(`${orig}/105102/1`, ev);
      distribuir(orig!, 'EVENTO', ev, 'CANCELAMENTO_POR_SUBSTITUICAO');
    }
    // Como a real: o campo "idDps" traz o Id da NFS-e.
    const resp = sim.adulterar ? sim.adulterar({ chaveAcesso: chave, xml }) : { chaveAcesso: chave, xml };
    return { status: 201, corpo: { ...base(), idDps: `NFS${chave}`, chaveAcesso: resp.chaveAcesso, nfseXmlGZipB64: compactar(resp.xml), alertas: [] } };
  }

  function distribuir(chave: string, tipo: string, xml: string, tipoEvento?: string) {
    const nsu = (sim.distribuidos.at(-1)?.NSU ?? 0) + 1;
    // Como o real: data e hora locais sem fuso, gzip em base64 simples.
    const doc: Distribuido = { NSU: nsu, ChaveAcesso: chave, TipoDocumento: tipo, ArquivoXml: compactar(xml), DataHoraGeracao: '2026-12-21T18:27:16.387' };
    if (tipoEvento) doc.TipoEvento = tipoEvento;
    sim.distribuidos.push(doc);
  }

  /** ADN Contribuintes. Imita o real: sem cnpjConsulta/cpfConsulta, 400 REJEICAO sem erro listado. */
  function adnContribuintes(p: string[], q: URLSearchParams): { status: number; corpo?: unknown } {
    const cab = { TipoAmbiente: 'HOMOLOGACAO', VersaoAplicativo: 'simulador', DataHoraProcessamento: '2026-12-21T19:20:02.31-03:00', Alertas: [] };
    const rejeicao = (erros: { Codigo: string; Descricao: string }[]) => ({
      status: 400,
      corpo: { TipoConsulta: 'InscricaoCertificado', StatusProcessamento: 'REJEICAO', LoteDFe: [], ...cab, Erros: erros },
    });
    const nada = (Codigo: string, Descricao: string, extra = {}) => ({
      status: 404,
      corpo: { ...extra, StatusProcessamento: 'NENHUM_DOCUMENTO_LOCALIZADO', LoteDFe: [], ...cab, Erros: [{ Codigo, Descricao }] },
    });
    const cnpj = q.get('cnpjConsulta');
    const cpf = q.get('cpfConsulta');
    const daInscricao = (d: Distribuido) => !cnpj || d.ChaveAcesso.slice(9, 23) === cnpj;

    if (p[1] === 'NFSe' && p[3] === 'Eventos' && p.length === 4) {
      if (sim.loteForcado) {
        const lote = sim.loteForcado;
        sim.loteForcado = undefined;
        return { status: 200, corpo: { StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: lote, ...cab, Erros: [] } };
      }
      // Chave de outro contribuinte (aqui: inscrição que não é a do certificado de teste): 404 E2241, como o real.
      if (p[2]!.slice(9, 23) !== '12345678000195')
        return nada('E2241', 'Chave de acesso da NFS-e não referencia o contribuinte solicitante e por isso não pode ser compartilhada.');
      const lista = sim.distribuidos.filter((d) => d.ChaveAcesso === p[2]);
      return lista.length
        ? { status: 200, corpo: { StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: lista, ...cab, Erros: [] } }
        : nada('E2240', 'Nenhum documento localizado - não existem documentos fiscais para a chave de acesso informada.');
    }
    if (cnpj && cpf) return rejeicao([{ Codigo: 'E2244', Descricao: 'Somente um dos campos cnpjConsulta ou cpfConsulta deve ser preenchido.' }]);
    if (cnpj && !/^\d{14}$/.test(cnpj)) return rejeicao([{ Codigo: 'E2246', Descricao: 'O CNPJ informado na consulta é inválido (dígito verificador).' }]);
    // Como o real: PrimeiroNSU aceita sem inscrição; a distribuição, não.
    if (p[1] === 'DFe' && p[2] === 'PrimeiroNSU' && p.length === 4) {
      const d = sim.distribuidos.find((x) => daInscricao(x) && x.DataHoraGeracao.startsWith(p[3]!.slice(0, 10)));
      return d
        ? { status: 200, corpo: { StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', PrimeiroNSU: d.NSU, ...cab, Erros: [] } }
        : { status: 404, corpo: { StatusProcessamento: 'NENHUM_DOCUMENTO_LOCALIZADO', ...cab, Erros: [] } };
    }
    if (!cnpj && !cpf) return rejeicao([]);
    const tipoConsulta = { TipoConsulta: 'CnpjBase' };
    if (p[1] === 'DFe' && p.length === 3 && /^\d+$/.test(p[2]!)) {
      const nsu = Number(p[2]);
      const forcado = sim.loteForcado;
      sim.loteForcado = undefined;
      const lote = forcado ?? sim.distribuidos.filter((d) => d.NSU > nsu && daInscricao(d)).slice(0, q.get('lote') === 'false' ? 1 : sim.loteAdn);
      return lote.length
        ? { status: 200, corpo: { ...tipoConsulta, StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: lote, ...cab, Erros: [] } }
        : nada('E2220', 'Nenhum documento localizado - não existem documentos fiscais para o contribuinte a partir do NSU informado.', tipoConsulta);
    }
    return { status: 404 }; // como o real: rota inexistente, sem corpo
  }

  /** ADN Parâmetros Municipais, com um município fictício (3550308) e um serviço. */
  function adnParametrizacao(p: string[]): { status: number; corpo?: unknown } {
    const servico = '01.01.01.000';
    const malFormada = { mensagem: 'Chamada mal formada. O código do serviço deve ser composto por nove dígitos.' };
    const conhecido = p[1] === '3550308';
    const aliq = { [servico]: [{ Incidencia: 'SIM', Aliq: 2.5, DtIni: '2026-01-01T00:00:00', DtFim: null }] };
    if (p[2] === 'convenio')
      return conhecido
        ? { status: 200, corpo: { parametrosConvenio: { aderenteAmbienteNacional: 1, aderenteEmissorNacional: 1, aderenteMAN: 0 }, mensagem: 'Parâmetros do convênio recuperados com sucesso.' } }
        : { status: 404, corpo: { parametrosConvenio: null, mensagem: 'Convênio para o  município não encontrado.' } };
    if (p[4] === 'aliquota' || p[3] === 'historicoaliquotas') {
      if (!/^\d{2}\.\d{2}\.\d{2}\.\d{3}$/.test(p[2]!)) return { status: 400, corpo: { aliquotas: null, ...malFormada } };
      return conhecido && p[2] === servico
        ? { status: 200, corpo: { aliquotas: aliq, mensagem: 'Alíquotas recuperadas com sucesso.' } }
        : { status: 404, corpo: { aliquotas: null, mensagem: 'Alíquotas não encontradas.' } };
    }
    if (p[3] === 'servicos')
      return { status: 200, corpo: { codigoMunicipio: Number(p[1]), competencia: p[2], servicos: conhecido ? [{ codigoTributacaoNacional: '010101', codigoTributacaoMunicipal: '000', descricao: 'Análise e desenvolvimento de sistemas.', aliquota: 2.5 }] : [] } };
    if (p[3] === 'retencoes')
      return { status: 200, corpo: { retencoes: { artigoSexto: { habilitado: true, historico: [] }, retencoesMunicipais: [] }, mensagem: 'ok' } };
    if (p[4] === 'regimes_especiais') {
      if (!/^\d{2}\.\d{2}\.\d{2}\.\d{3}$/.test(p[2]!)) return { status: 400, corpo: { regimesEspeciais: null, ...malFormada } };
      return { status: 200, corpo: { regimesEspeciais: null, mensagem: 'Não há regimes especiais.' } };
    }
    if (p[4] === 'beneficio') {
      if (!/^\d{11}$/.test(p[2]!)) return { status: 400, corpo: { beneficio: null, mensagem: 'Chamada mal formada. O número do benefício deve ser composto por 11 dígitos.' } };
      return { status: 404, corpo: { beneficio: null, mensagem: 'Benefício não encontrado.' } };
    }
    return { status: 404 }; // como o real: rota inexistente, sem corpo
  }

  async function rotear(req: IncomingMessage, res: ServerResponse, falha: Falha | undefined) {
    const url = new URL(req.url ?? '/', 'https://localhost');
    const p = url.pathname.split('/').filter(Boolean);
    let r: { status: number; corpo?: unknown };

    // O corpo é lido antes de falhar, para o cliente ver o pedido como enviado.
    const corpo = req.method === 'POST' ? await lerCorpo(req) : {};
    if (falha === 'reset-antes') return req.socket.destroy();
    if (falha === '503') return json(res, 503, { erro: 'indisponível' });

    if (req.method === 'GET' && p[0] === 'contribuintes') {
      r = adnContribuintes(p, url.searchParams);
    } else if (req.method === 'GET' && p[0] === 'parametrizacao') {
      r = adnParametrizacao(p);
    } else if (req.method === 'POST' && p.length === 1 && p[0] === 'nfse') {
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
      else if (eventos.has(k) || (tipo === '101101' && cancelada(p[1]!)))
        r = { status: 400, corpo: { ...base(), erro: { Codigo: 'E0840', Descricao: 'Evento já registrado' } } };
      else {
        const xml = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infEvento Id="EVT${p[1]}${tipo}001">${ped.replace(/^<\?xml[^>]*\?>/, '')}</infEvento></evento>`;
        eventos.set(k, xml);
        distribuir(p[1]!, 'EVENTO', xml, tipo === '101101' ? 'CANCELAMENTO' : `E${tipo}`);
        r = { status: 201, corpo: { ...base(), eventoXmlGZipB64: compactar(sim.adulterarEvento ? sim.adulterarEvento(xml) : xml) } };
      }
    } else if (req.method === 'GET' && p[0] === 'nfse' && p[2] === 'eventos' && p.length === 5) {
      const guardado = eventos.get(`${p[1]}/${p[3]}/${p[4]}`);
      const xml = guardado && sim.adulterarEvento ? sim.adulterarEvento(guardado) : guardado;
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
      r = { status: 404 }; // rota inexistente: 404 sem corpo, como o ADN real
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
