/**
 * Simulador da SEFIN Nacional e do ADN: HTTPS com mTLS, notas em memória,
 * falhas de rede e rejeições programáveis. Imita a API real, não o Swagger
 * (caixa dos campos, `idDps` com o Id da NFS-e, `/dps/{42 dígitos}`, base64
 * duplo na consulta de evento, e105102 automático na substituição). As rotas
 * do ADN ficam em /contribuintes e /parametrizacao; cada nota e evento
 * recebido entra na fila de distribuição. Rotas de controle em /__mock/.
 *
 * NFS-e e eventos saem assinados de verdade (RSA-SHA256, C14N exclusiva, como
 * a SEFIN), por uma AC própria do mock: `mock.ca` traz a AC do TLS e a de
 * assinatura, e serve para `ca` e para `assinatura.raizes` do cliente. Também
 * como a real: a DPS embutida volta com o bloco Signature reserializado (tags
 * autofechadas) e a consulta de evento, com dupla codificação UTF-8.
 */
import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { setTimeout as esperar } from 'node:timers/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { gerarAssinante, gerarCertificados } from './certificados.ts';
import { assinarXml, duplaCodificacao, reserializar } from './assinatura.ts';
import { conferir } from './conferir.ts';

const compactar = (xml: string): string => gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
function descompactar(b64: string): string {
  const buf = Buffer.from(b64, 'base64');
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) throw new Error('conteúdo não é gzip em base64');
  return gunzipSync(buf, { maxOutputLength: LIMITE }).toString('utf8');
}
const LIMITE = 10 * 1024 * 1024;

/**
 * reset-antes: corta a conexão sem processar. reset-depois: processa e corta.
 * 503 / 503-depois: idem, respondendo 503. lento: processa e demora a responder.
 * gigante / gigante-sem-tamanho: processa e responde 2 MB (com e sem Content-Length).
 */
export type Falha = 'reset-antes' | 'reset-depois' | '503' | '503-depois' | 'lento' | 'gigante' | 'gigante-sem-tamanho';
const FALHAS: readonly Falha[] = ['reset-antes', 'reset-depois', '503', '503-depois', 'lento', 'gigante', 'gigante-sem-tamanho'];

export interface MensagemMock {
  Codigo: string;
  Descricao: string;
}

export interface OpcoesMock {
  /** Porta (padrão: 0, uma livre). */
  porta?: number;
  /** Endereço de escuta (padrão: 127.0.0.1). */
  host?: string;
  /**
   * Certificado do servidor. Padrão: CA e certificado gerados na hora para
   * localhost e 127.0.0.1 (o cliente confia em `mock.ca`).
   */
  tls?: { key: string | Buffer; cert: string | Buffer; ca: string };
  /** Nomes e IPs extras no certificado gerado (ex.: o nome do container). */
  nomes?: string[];
  /**
   * CA dos certificados de cliente aceitos. Padrão: qualquer certificado de
   * cliente (o A1 real chega por uma cadeia ICP-Brasil que o mock não conhece),
   * mas sem certificado a requisição é recusada (401).
   */
  caClientes?: string | Buffer;
  /** Prazo para receber uma requisição inteira, em ms (padrão 30 s); conexão ociosa cai no dobro. */
  prazoMs?: number;
  /**
   * Confere a assinatura da DPS e do pedido de evento, como a SEFIN (padrão:
   * true). Sem assinatura, E0717; assinatura que não confere, E0714. A cadeia e
   * o titular do certificado não são conferidos. `false` aceita qualquer coisa.
   */
  conferirAssinatura?: boolean;
}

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

export interface Mock {
  url: string;
  /** AC do TLS e AC de assinatura (PEM, dois blocos): use em `ca` e em `assinatura.raizes` do cliente. */
  ca: string;
  /** Só a AC de assinatura (PEM). */
  caAssinatura: string;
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
  /**
   * Adultera a resposta do POST /nfse (testes de defesa do cliente), como se a
   * própria SEFIN errasse: o XML devolvido é assinado de novo.
   */
  adulterar?: ((resposta: { chaveAcesso: string; xml: string }) => { chaveAcesso: string; xml: string }) | undefined;
  /** Idem para o XML de evento devolvido no registro e na consulta de eventos (também assinado de novo). */
  adulterarEvento?: ((eventoXml: string) => string) | undefined;
  /**
   * Altera a NFS-e ou o evento já assinado, como um intermediário na rede
   * (emissão, consultas, eventos e distribuição do ADN): a assinatura não confere mais.
   */
  interceptar?: ((xml: string) => string) | undefined;
  /** Rejeição de regra: devolve erros para recusar a DPS. */
  regra?: ((dpsXml: string) => MensagemMock[] | undefined) | undefined;
  /** Volta ao estado inicial: sem notas, eventos, falhas, regras nem adulterações. */
  limpar(): void;
  fechar(): Promise<void>;
}

const ID_PEDIDO = /^PRE(?:[0-9]{56}|[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]{7})$/;

function chaveFalsa(idDps: string, n: number): string {
  // 50 posições, no formato do leiaute: município (7), ambiente gerador (1),
  // tipo de inscrição (1), inscrição (14), número (13), AAMM (4), código (9) e DV (1).
  // Só dígitos, como as chaves reais, e DV por módulo 11 (pesos 2 a 9 da direita para a esquerda).
  const corpo = idDps.slice(3, 10) + '2' + idDps.slice(10, 25) + String(n).padStart(13, '0') + '2612' + '000009999';
  let soma = 0;
  for (let i = 0; i < corpo.length; i++) soma += Number(corpo[corpo.length - 1 - i]) * ((i % 8) + 2);
  const dv = 11 - (soma % 11);
  return corpo + (dv >= 10 ? 0 : dv);
}

/** Inicia o mock. `mock.url` é o endereço base para os clientes SEFIN e ADN. */
export async function iniciarMock(op: OpcoesMock = {}): Promise<Mock> {
  const prazo = op.prazoMs ?? 30_000;
  const conferirAssinatura = op.conferirAssinatura ?? true;
  const tls = op.tls ?? gerarCertificados(['localhost', '127.0.0.1', ...(op.nomes ?? [])]);
  const assinante = gerarAssinante();
  const assinarNfse = (xml: string) => assinarXml(xml, 'infNFSe', assinante);
  const assinarEvento = (xml: string) => assinarXml(xml, 'infEvento', assinante);
  /** O que sai para o cliente: com a interceptação de teste, se houver. */
  const saida = (xml: string) => (sim.interceptar ? sim.interceptar(xml) : xml);
  const servir = (docs: Distribuido[]): Distribuido[] =>
    sim.interceptar ? docs.map((d) => ({ ...d, ArquivoXml: compactar(saida(descompactar(d.ArquivoXml))) })) : docs;
  const notas = new Map<string, Nota>(); // por chave
  const porDps = new Map<string, string>(); // idDps -> chave
  const eventos = new Map<string, string>();
  const agendadas: { rota: string; falha: Falha }[] = [];
  let seq = 0;

  const sim: Mock = {
    url: '',
    ca: String(tls.ca).trimEnd() + '\n' + assinante.ca,
    caAssinatura: assinante.ca,
    chamadas: [],
    conexoes: 0,
    notas,
    distribuidos: [],
    loteAdn: 50,
    falhar(rota, ...falhas) {
      for (const falha of falhas) agendadas.push({ rota, falha });
    },
    limpar() {
      notas.clear();
      porDps.clear();
      eventos.clear();
      agendadas.length = 0;
      seq = 0;
      sim.chamadas.length = 0;
      sim.distribuidos.length = 0;
      sim.loteAdn = 50;
      sim.loteForcado = sim.adulterar = sim.adulterarEvento = sim.interceptar = sim.regra = undefined;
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
  const base = () => ({ tipoAmbiente: 2, versaoAplicativo: 'nfse-lite-mock', dataHoraProcessamento: new Date().toISOString() });

  async function lerCorpo(req: IncomingMessage): Promise<Record<string, unknown>> {
    const partes: Buffer[] = [];
    let total = 0;
    for await (const p of req) {
      total += (p as Buffer).length;
      if (total > LIMITE) throw new ErroPedido(413, 'corpo acima de 10 MB');
      partes.push(p as Buffer);
    }
    if (!partes.length) return {};
    try {
      const v: unknown = JSON.parse(Buffer.concat(partes).toString('utf8'));
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      // cai no erro abaixo
    }
    throw new ErroPedido(400, 'corpo não é um objeto JSON');
  }
  const textoDe = (v: unknown) => (typeof v === 'string' ? v : '');

  /** Autor do evento gerado pela SEFIN: a inscrição da chave (posições 10 a 23; CPF com 000 à esquerda). */
  const autor = (chave: string) => (chave[8] === '1' ? `<CPFAutor>${chave.slice(12, 23)}</CPFAutor>` : `<CNPJAutor>${chave.slice(9, 23)}</CNPJAutor>`);

  /**
   * NFS-e na sequência do leiaute (TCNFSe): os campos que a SEFIN calcula vêm
   * da DPS ou são fictícios; a DPS do cliente vai como veio.
   */
  function montarNfse(chave: string, n: number, idDps: string, dps: string): string {
    const campo = (re: RegExp) => re.exec(dps)?.[1];
    const prest = campo(/<(?:[\w.-]+:)?prest>([\s\S]*?)<\/(?:[\w.-]+:)?prest>/) ?? '';
    const doc = /<(CNPJ|CPF)>(\d+)<\/\1>/.exec(prest);
    const insc = doc ? `<${doc[1]}>${doc[2]}</${doc[1]}>` : `<CNPJ>${idDps.slice(11, 25)}</CNPJ>`;
    const im = /<IM>([^<]+)<\/IM>/.exec(prest)?.[1];
    const nome = /<xNome>([^<]+)<\/xNome>/.exec(prest)?.[1] ?? 'PRESTADOR SIMULADO LTDA';
    const cMun = campo(/<cLocEmi>(\d{7})<\/cLocEmi>/) ?? idDps.slice(3, 10);
    const vServ = campo(/<vServ>([\d.]+)<\/vServ>/) ?? '0.00';
    const tribNac = campo(/<cTribNac>(\d{6})<\/cTribNac>/) ?? '010101';
    const dpsSemDecl = reserializar(dps.replace(/^<\?xml[^>]*\?>/, ''));
    return assinarNfse(
      `<?xml version="1.0" encoding="utf-8"?><NFSe versao="${versaoDe(dps)}" xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${chave}">` +
      `<xLocEmi>Município Simulado</xLocEmi><xLocPrestacao>Município Simulado</xLocPrestacao><nNFSe>${n}</nNFSe>` +
      `<cLocIncid>${cMun}</cLocIncid><xLocIncid>Município Simulado</xLocIncid><xTribNac>Serviço simulado ${tribNac}.</xTribNac>` +
      `<verAplic>nfse-lite-mock</verAplic><ambGer>2</ambGer><tpEmis>1</tpEmis><procEmi>1</procEmi><cStat>100</cStat>` +
      `<dhProc>${agoraBrasilia()}</dhProc><nDFSe>${n}</nDFSe>` +
      `<emit>${insc}${im ? `<IM>${im}</IM>` : ''}<xNome>${nome}</xNome><enderNac><xLgr>Rua Simulada</xLgr><nro>1</nro>` +
      `<xBairro>Centro</xBairro><cMun>${cMun}</cMun><UF>SP</UF><CEP>01001000</CEP></enderNac></emit>` +
      `<valores><vLiq>${vServ}</vLiq></valores>${dpsSemDecl}</infNFSe></NFSe>`
    );
  }

  /** Evento (TCEvento) com o pedido do cliente dentro, como a SEFIN devolve. */
  function montarEvento(chave: string, tipo: string, pedido: string): string {
    const ped = pedido.replace(/^<\?xml[^>]*\?>/, '');
    const id = `EVT${chave}${tipo}001`;
    return assinarEvento(
      `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="${versaoDe(ped)}"><infEvento Id="${id}"><verAplic>nfse-lite-mock</verAplic>` +
      `<ambGer>2</ambGer><nSeqEvento>001</nSeqEvento><dhProc>${agoraBrasilia()}</dhProc><nDFSe>${sim.distribuidos.length + 1}</nDFSe>` +
      `${ped}</infEvento></evento>`
    );
  }

  const cancelada = (chave: string) => eventos.has(`${chave}/101101/1`) || eventos.has(`${chave}/105102/1`);

  function processarDps(entrada: string): { status: number; corpo?: unknown } {
    // Sem a conferência: busca no texto (prefixo de namespace e aspas simples são XML válido).
    const achado = /<(?:[\w.-]+:)?infDPS\b[^>]*?\sId=(["'])(DPS\d{42})\1/.exec(entrada)?.[2];
    const conferida = conferirAssinatura ? conferir(entrada, 'DPS', 'infDPS') : undefined;
    if (conferida && 'Codigo' in conferida) return { status: 400, corpo: { ...base(), ...(achado ? { idDPS: achado } : {}), erros: [conferida] } };
    // Com a conferência, o Id é o do infDPS assinado.
    const idDps = conferida ? (/^DPS\d{42}$/.test(conferida.id) ? conferida.id : undefined) : achado;
    if (!idDps) return { status: 400, corpo: { ...base(), erros: [{ Codigo: 'E1235', Descricao: 'Falha no schema XML' }] } };
    // Com a conferência, o resto lê a forma canônica do que foi conferido (CDATA vira texto escapado).
    const dps = conferida ? conferida.texto : entrada;
    if (porDps.has(idDps)) {
      return {
        status: 400,
        corpo: { ...base(), idDPS: idDps, erros: [{ Codigo: 'E0014', Descricao: 'Conjunto de Série, Número, Código do Município Emissor e CNPJ/CPF informado nesta DPS já existe' }] },
      };
    }
    const recusa = sim.regra?.(dps);
    if (recusa?.length) return { status: 400, corpo: { ...base(), idDPS: idDps, erros: recusa } };
    // Substituição, como a real: a original precisa existir e não estar cancelada.
    const subst = /<(?:[\w.-]+:)?subst>\s*<(?:[\w.-]+:)?chSubstda>([0-9A-Z]{50})<\/(?:[\w.-]+:)?chSubstda>\s*<(?:[\w.-]+:)?cMotivo>(\d+)<\/(?:[\w.-]+:)?cMotivo>\s*(?:<(?:[\w.-]+:)?xMotivo>([^<]*)<\/(?:[\w.-]+:)?xMotivo>)?/.exec(dps);
    if (subst && !notas.has(subst[1]!))
      return { status: 400, corpo: { ...base(), idDPS: idDps, erros: [{ Codigo: 'E0044', Descricao: 'NFS-e não existe na base de dados do autorizador de NFS-e nacional. Informe uma chave de NFS-e existente.' }] } };
    if (subst && cancelada(subst[1]!))
      return { status: 400, corpo: { ...base(), idDPS: idDps, erros: [{ Codigo: 'E0046', Descricao: 'Uma NFS-e cancelada não pode ser substituída. Informe uma chave de NFS-e não cancelada anteriormente.' }] } };
    const chave = chaveFalsa(idDps, ++seq);
    const xml = montarNfse(chave, seq, idDps, dps);
    notas.set(chave, { idDps, chave, xml });
    porDps.set(idDps, chave);
    distribuir(chave, 'NFSE', xml);
    if (subst) {
      // A SEFIN registra sozinha o cancelamento por substituição na original.
      const [, orig, cMotivo, xMotivo] = subst;
      const ped =
        `<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="${versaoDe(dps)}"><infPedReg Id="PRE${orig}105102"><tpAmb>2</tpAmb>` +
        `<verAplic>ApiDps_v0.0.1</verAplic><dhEvento>${agoraBrasilia()}</dhEvento>${autor(orig!)}<chNFSe>${orig}</chNFSe>` +
        `<e105102><xDesc>Cancelamento de NFS-e por Substituição</xDesc>` +
        `<cMotivo>${cMotivo}</cMotivo>${xMotivo ? `<xMotivo>${xMotivo}</xMotivo>` : ''}<chSubstituta>${chave}</chSubstituta></e105102></infPedReg>` +
        `</pedRegEvento>`; // como a real: o pedido que a própria SEFIN gera vai sem assinatura
      const ev = montarEvento(orig!, '105102', ped);
      eventos.set(`${orig}/105102/1`, ev);
      distribuir(orig!, 'EVENTO', ev, 'CANCELAMENTO_POR_SUBSTITUICAO');
    }
    // Como a real: o campo "idDps" traz o Id da NFS-e.
    const resp = sim.adulterar ? sim.adulterar({ chaveAcesso: chave, xml }) : { chaveAcesso: chave, xml };
    const devolvido = sim.adulterar ? assinarNfse(resp.xml) : resp.xml;
    return { status: 201, corpo: { ...base(), idDps: `NFS${chave}`, chaveAcesso: resp.chaveAcesso, nfseXmlGZipB64: compactar(saida(devolvido)), alertas: [] } };
  }

  function distribuir(chave: string, tipo: string, xml: string, tipoEvento?: string) {
    const nsu = (sim.distribuidos.at(-1)?.NSU ?? 0) + 1;
    // Como o real: data e hora locais sem fuso, gzip em base64 simples.
    const doc: Distribuido = { NSU: nsu, ChaveAcesso: chave, TipoDocumento: tipo, ArquivoXml: compactar(xml), DataHoraGeracao: agoraBrasilia(true) };
    if (tipoEvento) doc.TipoEvento = tipoEvento;
    sim.distribuidos.push(doc);
  }

  /** ADN Contribuintes. Imita o real: sem cnpjConsulta/cpfConsulta, 400 REJEICAO sem erro listado. */
  function adnContribuintes(p: string[], q: URLSearchParams, inscricao: string | undefined): { status: number; corpo?: unknown } {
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
        return { status: 200, corpo: { StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: servir(lote), ...cab, Erros: [] } };
      }
      // Chave de outro contribuinte (inscrição que não é a do certificado de cliente): 404 E2241, como o real.
      if (inscricao && !p[2]!.slice(9, 23).endsWith(inscricao))
        return nada('E2241', 'Chave de acesso da NFS-e não referencia o contribuinte solicitante e por isso não pode ser compartilhada.');
      const lista = sim.distribuidos.filter((d) => d.ChaveAcesso === p[2]);
      return lista.length
        ? { status: 200, corpo: { StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: servir(lista), ...cab, Erros: [] } }
        : nada('E2240', 'Nenhum documento localizado - não existem documentos fiscais para a chave de acesso informada.');
    }
    if (cnpj && cpf) return rejeicao([{ Codigo: 'E2244', Descricao: 'Somente um dos campos cnpjConsulta ou cpfConsulta deve ser preenchido.' }]);
    if (cnpj && !cnpjValido(cnpj)) return rejeicao([{ Codigo: 'E2246', Descricao: 'O CNPJ informado na consulta é inválido (dígito verificador).' }]);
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
        ? { status: 200, corpo: { ...tipoConsulta, StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: servir(lote), ...cab, Erros: [] } }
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

  /** Rotas de controle, para quem usa o mock de fora (Docker, outra linguagem). */
  function controle(metodo: string, p: string[], corpo: Record<string, unknown>): { status: number; corpo?: unknown } {
    if (metodo === 'GET' && p[1] === 'estado')
      return { status: 200, corpo: { notas: notas.size, eventos: eventos.size, distribuidos: sim.distribuidos.length, chamadas: sim.chamadas.length } };
    if (metodo === 'POST' && p[1] === 'limpar') {
      sim.limpar();
      return { status: 204 };
    }
    if (metodo === 'POST' && p[1] === 'falhar') {
      const rota = textoDe(corpo.rota);
      const falhas = Array.isArray(corpo.falhas) ? corpo.falhas : [];
      if (!/^(GET|HEAD|POST) \/\S*$/.test(rota) || !falhas.length || !falhas.every((f) => FALHAS.includes(f as Falha)))
        return { status: 400, corpo: { erro: `use {"rota": "POST /nfse", "falhas": [${FALHAS.map((f) => `"${f}"`).join(', ')}]}` } };
      sim.falhar(rota, ...(falhas as Falha[]));
      return { status: 204 };
    }
    if (metodo === 'POST' && p[1] === 'rejeitar') {
      // As próximas `vezes` DPS (padrão 1) são recusadas com estes erros.
      const erros = (Array.isArray(corpo.erros) ? corpo.erros : []).filter(
        (e): e is MensagemMock => !!e && typeof (e as MensagemMock).Codigo === 'string' && typeof (e as MensagemMock).Descricao === 'string',
      );
      let vezes = Number(corpo.vezes ?? 1);
      if (!erros.length || !Number.isSafeInteger(vezes) || vezes < 1)
        return { status: 400, corpo: { erro: 'use {"erros": [{"Codigo": "E0187", "Descricao": "..."}], "vezes": 1}' } };
      sim.regra = () => (vezes-- > 0 ? erros : undefined);
      return { status: 204 };
    }
    return { status: 404 };
  }

  async function rotear(req: IncomingMessage, res: ServerResponse, falha: Falha | undefined, inscricao: string | undefined) {
    const url = new URL(req.url ?? '/', 'https://localhost');
    const p = semPrefixo(url.pathname).split('/').filter(Boolean);
    let r: { status: number; corpo?: unknown };

    // O corpo é lido antes de falhar, para o cliente ver o pedido como enviado.
    const corpo = req.method === 'POST' ? await lerCorpo(req) : {};
    if (p[0] === '__mock') {
      const c = controle(req.method ?? '', p, corpo);
      return json(res, c.status, c.corpo);
    }
    if (falha === 'reset-antes') return req.socket.destroy();
    if (falha === '503') return json(res, 503, { erro: 'indisponível' });

    if (req.method === 'GET' && p[0] === 'contribuintes') {
      r = adnContribuintes(p, url.searchParams, inscricao);
    } else if (req.method === 'GET' && p[0] === 'parametrizacao') {
      r = adnParametrizacao(p);
    } else if (req.method === 'POST' && p.length === 1 && p[0] === 'nfse') {
      r = processarDps(descompactar(textoDe(corpo.dpsXmlGZipB64)));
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
        ? { status: 200, corpo: { ...base(), chaveAcesso: n.chave, nfseXmlGZipB64: compactar(saida(n.xml)) } }
        : { status: 404, corpo: { ...base(), erro: { codigo: 'E404', descricao: 'Chave de acesso não encontrada.' } } };
    } else if (req.method === 'POST' && p[0] === 'nfse' && p[2] === 'eventos' && p.length === 3) {
      const ped = descompactar(textoDe(corpo.pedidoRegistroEventoXmlGZipB64));
      const conferido = conferirAssinatura ? conferir(ped, 'pedRegEvento', 'infPedReg') : undefined;
      // Com a conferência, o tipo vem do infPedReg assinado; sem ela, do texto.
      const tipo = conferido ? ('Codigo' in conferido ? undefined : conferido.tipoEvento) : /<e(\d{6})>/.exec(ped)?.[1];
      const k = `${p[1]}/${tipo}/1`;
      if (conferido && 'Codigo' in conferido) r = { status: 400, corpo: { ...base(), erro: conferido } };
      // TSIdPedRegEvt (1.01: só dígitos; 1.02: CNPJ alfanumérico), com a chave e o tipo deste pedido.
      else if (conferido && (!ID_PEDIDO.test(conferido.id) || conferido.id.slice(3, 53) !== p[1] || conferido.id.slice(53, 59) !== tipo))
        r = { status: 400, corpo: { ...base(), erro: { Codigo: 'E1235', Descricao: 'Falha no schema XML', Complemento: `Id do pedido ${conferido.id} fora do padrão ou de outra chave ou tipo` } } };
      else if (!notas.has(p[1]!)) r = { status: 400, corpo: { ...base(), erro: { codigo: 'E0840', descricao: 'NFS-e inexistente' } } };
      else if (eventos.has(k) || (tipo === '101101' && cancelada(p[1]!)))
        r = { status: 400, corpo: { ...base(), erro: { Codigo: 'E0840', Descricao: 'Evento já registrado' } } };
      else {
        const xml = montarEvento(p[1]!, tipo ?? '000000', conferido && !('Codigo' in conferido) ? conferido.texto : ped);
        eventos.set(k, xml);
        distribuir(p[1]!, 'EVENTO', xml, tipo === '101101' ? 'CANCELAMENTO' : `E${tipo}`);
        r = { status: 201, corpo: { ...base(), eventoXmlGZipB64: compactar(saida(sim.adulterarEvento ? assinarEvento(sim.adulterarEvento(xml)) : xml)) } };
      }
    } else if (req.method === 'GET' && p[0] === 'nfse' && p[2] === 'eventos' && p.length === 5) {
      const guardado = eventos.get(`${p[1]}/${p[3]}/${p[4]}`);
      const xml = guardado && saida(sim.adulterarEvento ? assinarEvento(sim.adulterarEvento(guardado)) : guardado);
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
                  // Como a real: dupla codificação UTF-8 no texto ("Substituição" vira "SubstituiÃ§Ã£o").
                  arquivoXml: Buffer.from(compactar(duplaCodificacao(xml))).toString('base64'),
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
      key: tls.key,
      cert: tls.cert,
      requestCert: true,
      // Cliente lento não segura o mock: prazo para cabeçalho e requisição inteira.
      headersTimeout: Math.min(10_000, prazo),
      requestTimeout: prazo,
      connectionsCheckingInterval: Math.min(5_000, Math.max(100, prazo / 4)),
      // Com caClientes, como a SEFIN: certificado fora da CA, sem conversa. Sem
      // ela, aceita qualquer certificado (o A1 real), mas exige um (401 abaixo).
      ...(op.caClientes ? { ca: op.caClientes, rejectUnauthorized: true } : { rejectUnauthorized: false }),
    },
    (req, res) => {
      const rota = `${req.method} ${new URL(req.url ?? '/', 'https://localhost').pathname}`;
      sim.chamadas.push(rota);
      // As AC (TLS e assinatura) são públicas: saem sem certificado de cliente (curl -k .../__mock/ca > ca.pem).
      if (rota === 'GET /__mock/ca') {
        res.writeHead(200, { 'Content-Type': 'application/x-pem-file', 'Content-Length': Buffer.byteLength(sim.ca) });
        return void res.end(sim.ca);
      }
      const peer = (req.socket as TLSSocket).getPeerCertificate();
      if (!peer?.subject) return json(res, 401, { erro: 'sem certificado de cliente' });
      // CN ICP-Brasil: "RAZÃO SOCIAL:12345678000195" (ou ":CPF" num e-CPF).
      const cn = Array.isArray(peer.subject.CN) ? peer.subject.CN[0] : peer.subject.CN;
      const inscricao = /:(\d{11}|\d{14})$/.exec(cn ?? '')?.[1];
      // Falhas agendadas casam com o caminho sem o prefixo oficial (POST /nfse vale para /SefinNacional/nfse).
      const normal = `${req.method} ${semPrefixo(new URL(req.url ?? '/', 'https://localhost').pathname)}`;
      const i = agendadas.findIndex((a) => normal === a.rota || normal.startsWith(a.rota + '/'));
      const falha = i >= 0 ? agendadas.splice(i, 1)[0]!.falha : undefined;
      rotear(req, res, falha, inscricao).catch((e: unknown) =>
        e instanceof ErroPedido ? json(res, e.status, { erro: e.message }) : json(res, 500, { erro: String(e) }),
      );
    },
  );
  server.maxConnections = 256;
  server.setTimeout(2 * prazo, (socket) => socket.destroy());
  server.on('secureConnection', () => sim.conexoes++);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(op.porta ?? 0, op.host ?? '127.0.0.1', resolve);
  });
  const host = op.host ?? '127.0.0.1';
  const nomeUrl = host === '127.0.0.1' || host === '0.0.0.0' || host === '::' ? 'localhost' : host;
  sim.url = `https://${nomeUrl}:${(server.address() as AddressInfo).port}`;
  return sim;
}

/** Tira os prefixos dos endereços oficiais (/SefinNacional, /API/SefinNacional, /v2): o SDK pode usar a URL base inteira. */
function semPrefixo(caminho: string): string {
  return caminho.replace(/^\/(?:api\/sefinnacional|sefinnacional|v2)(?=\/|$)/i, '') || '/';
}

/** Versão do leiaute do documento recebido (atributo versao da raiz): a SEFIN responde na mesma. */
function versaoDe(xml: string): string {
  return /^(?:<\?xml[^>]*\?>)?\s*<(?:[\w.-]+:)?\w+\b[^>]*?\sversao=(["'])(1\.0[0-2])\1/.exec(xml)?.[2] ?? '1.02';
}

/**
 * Agora em Brasília: "2026-12-21T18:27:16-03:00" (leiaute) ou, como o
 * DataHoraGeracao do ADN, "2026-12-21T18:27:16.387" (sem fuso).
 */
function agoraBrasilia(semFuso = false): string {
  const d = new Date(Date.now() - 3 * 3_600_000).toISOString(); // o Brasil não tem horário de verão desde 2019
  return semFuso ? d.slice(0, 23) : `${d.slice(0, 19)}-03:00`;
}

/** CNPJ numérico de 14 dígitos com os dois dígitos verificadores certos. */
function cnpjValido(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cnpj[i]) * ((n - 1 - i) % 8 + 2);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(cnpj[12]) && dv(13) === Number(cnpj[13]);
}

class ErroPedido extends Error {
  readonly status: number;
  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}
