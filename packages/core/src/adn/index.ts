/**
 * Cliente do ADN (Ambiente de Dados Nacional): distribuição de documentos
 * por NSU, eventos de uma NFS-e e parâmetros municipais. Só consultas (GET),
 * todas seguras de repetir.
 */
import { setTimeout as esperar } from 'node:timers/promises';
import { campo, ErroAssinatura, ErroComunicacao, ErroSefin, mensagens, texto, type MensagemSefin } from '../sefin/erros.ts';
import { criarTransporte, descompactar, type RespostaHttp } from '../sefin/http.ts';
import { AssinaturaInvalida, criarConferencia, type Conferencia, type OpcoesAssinatura } from '../sign/confianca.ts';
import { chaveDoId, marcacaoSimples } from '../xml/id.ts';

export type Ambiente = 'producao' | 'producaoRestrita';

export const ENDERECOS_ADN: Record<Ambiente, string> = {
  producao: 'https://adn.nfse.gov.br',
  producaoRestrita: 'https://adn.producaorestrita.nfse.gov.br',
};

export interface OpcoesAdn {
  /** O certificado A1 (de `carregarCertificado`), ou chave e cadeia em PEM com o CNPJ/CPF do titular. */
  certificado: { paraTls(): { key: string; cert: string }; cnpj?: string | undefined; cpf?: string | undefined };
  ambiente: Ambiente;
  /** Endereço base explícito (ex.: um simulador). Os caminhos /contribuintes e /parametrizacao são acrescentados. */
  url?: string;
  ca?: string | Buffer;
  timeoutMs?: number;
  limiteResposta?: number;
  /** Tentativas em falhas de comunicação. Padrão: 3. */
  tentativas?: number;
  espera?: (tentativa: number) => number;
  /**
   * Conferência da assinatura da SEFIN nas NFS-e e nos eventos distribuídos
   * (como em `criarClienteSefin`). Padrão: ligada, ICP-Brasil; `false` desliga.
   * DPS e pedidos de evento, assinados pelo contribuinte, não são conferidos.
   */
  assinatura?: OpcoesAssinatura | false;
}

export type TipoDocumento = 'NFSE' | 'EVENTO' | 'DPS' | 'PEDIDO_REGISTRO_EVENTO' | 'CNC' | (string & {});

export interface DocumentoDistribuido {
  nsu: number;
  chaveAcesso: string;
  tipo: TipoDocumento;
  /** Para eventos: CANCELAMENTO, CANCELAMENTO_POR_SUBSTITUICAO, CONFIRMACAO_TOMADOR... */
  tipoEvento?: string;
  /** XML do documento (já descompactado). */
  xml: string;
  /** Data e hora em que o ADN gerou o documento. */
  geradoEm?: string;
}

export interface Lote {
  documentos: DocumentoDistribuido[];
  /** Maior NSU recebido (ou o NSU pedido, se não veio nada): guarde para a próxima consulta. */
  ultimoNsu: number;
  /** true quando não há mais documentos depois de `ultimoNsu` por enquanto. */
  fim: boolean;
  /** Como o ADN autorizou a consulta: InscricaoCertificado, CnpjBase ou Procuracao. */
  tipoConsulta?: string;
  alertas: MensagemSefin[];
}

export interface FiltroInscricao {
  /**
   * CNPJ consultado (14 dígitos). Padrão: o do certificado. Na prática, o ADN
   * rejeita a consulta sem cnpjConsulta mesmo para o próprio contribuinte
   * (400 sem erro listado), embora a documentação diga que é opcional.
   */
  cnpj?: string;
  /** CPF consultado (11 dígitos), em vez do CNPJ. */
  cpf?: string;
}

/** Código do serviço no formato que a parametrização aceita: "01.01.01.000". */
export function codigoServico(codigo: string): string {
  const d = codigo.replace(/\D/g, '');
  if (d.length !== 6 && d.length !== 9) throw new RangeError(`código de serviço deve ter 6 (cTribNac) ou 9 dígitos (cTribNac + cTribMun): ${codigo}`);
  const c = d.length === 6 ? d + '000' : d;
  return `${c.slice(0, 2)}.${c.slice(2, 4)}.${c.slice(4, 6)}.${c.slice(6)}`;
}

// Dia de uma Date no horário de Brasília (o das datas fiscais), não em UTC:
// às 22h de 21/12 em Brasília já é 22/12 em UTC.
const DIA_BRASILIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

function data(d: Date | string): string {
  if (typeof d !== 'string' && Number.isNaN(d.getTime())) throw new RangeError('data inválida');
  const s = typeof d === 'string' ? d : DIA_BRASILIA.format(d);
  const m = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(s);
  if (!m) throw new RangeError(`data inválida (use AAAA-MM-DD): ${s}`);
  return m[1]!;
}

function municipio(m: string | number): string {
  const s = String(m);
  if (!/^\d{7}$/.test(s)) throw new RangeError(`município deve ser o código IBGE de 7 dígitos: ${s}`);
  return s;
}

export interface ClienteAdn {
  /** Um lote de documentos depois do NSU informado (exclusive). */
  distribuir(nsu: number, opcoes?: FiltroInscricao & { lote?: boolean }): Promise<Lote>;
  /**
   * Todos os documentos depois do NSU, lote a lote, até o fim da fila.
   * Guarde `documento.nsu` à medida que processa: é de onde continuar.
   */
  documentos(desdeNsu: number, opcoes?: FiltroInscricao): AsyncGenerator<DocumentoDistribuido, void, undefined>;
  /** Primeiro NSU gerado para o contribuinte na data, ou null se não houver documento nela. */
  primeiroNsu(dia: Date | string, opcoes?: FiltroInscricao): Promise<number | null>;
  /** A NFS-e e os eventos vinculados a ela (vazio se a chave não tiver documentos). */
  eventosDaNfse(chaveAcesso: string): Promise<DocumentoDistribuido[]>;
  parametros: ParametrosMunicipais;
  fechar(): void;
}

/** Respostas da parametrização municipal, nos nomes da API. */
export interface ParametrosMunicipais {
  convenio(municipio: string | number): Promise<Record<string, unknown> | null>;
  /** Alíquotas do serviço na competência. Aceita "010101", "010101000" ou "01.01.01.000". */
  aliquota(municipio: string | number, servico: string, competencia: Date | string): Promise<AliquotaMunicipal[]>;
  historicoAliquotas(municipio: string | number, servico: string): Promise<AliquotaMunicipal[]>;
  servicos(municipio: string | number, competencia: Date | string): Promise<ServicoMunicipal[]>;
  retencoes(municipio: string | number, competencia: Date | string): Promise<Record<string, unknown> | null>;
  regimesEspeciais(municipio: string | number, servico: string, competencia: Date | string): Promise<Record<string, unknown> | null>;
  /** Benefício municipal pelo número (11 dígitos). */
  beneficio(municipio: string | number, numeroBeneficio: string, competencia: Date | string): Promise<Record<string, unknown> | null>;
}

export interface AliquotaMunicipal {
  /** "SIM" quando o ISSQN incide. */
  incidencia: string;
  /** Alíquota em %, ex.: 2.5. */
  aliquota: number;
  inicio: string;
  fim: string | null;
}

export interface ServicoMunicipal {
  codigoTributacaoNacional: string;
  codigoTributacaoMunicipal: string;
  descricao: string;
  aliquota: number;
}

const CHAVE = /^[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]$/;
// Id do documento no XML, como no real: <NFSe><infNFSe Id="NFS{chave}"> e
// <evento><infEvento Id="EVT{chave}{tipo (6)}{seq (3)}">, lidos pela estrutura.
const chaveNoXml = (tipo: string, xml: string): string | undefined =>
  tipo === 'NFSE' ? chaveDoId(xml, 'NFSe', 'infNFSe', 'NFS') : chaveDoId(xml, 'evento', 'infEvento', 'EVT', 9);

/**
 * Um documento do lote. XML ilegível, de outra chave ou com assinatura que não
 * confere é erro (com o NSU), nunca um lote menor em silêncio: pular um
 * documento perderia uma nota ou um cancelamento. NFS-e e evento precisam
 * trazer no XML a chave dos metadados e a assinatura da SEFIN.
 */
async function documento(d: Record<string, unknown>, conferir: Conferencia | undefined): Promise<DocumentoDistribuido> {
  const nsu = Number(campo(d, 'NSU'));
  if (!Number.isSafeInteger(nsu)) throw new Error('documento do ADN sem NSU');
  const b64 = texto(d, 'ArquivoXml');
  let xml: string;
  try {
    if (!b64) throw new Error('sem ArquivoXml');
    xml = descompactar(b64);
  } catch (e) {
    throw new Error(`documento NSU ${nsu} do ADN ilegível: ${(e as Error).message}`, { cause: e });
  }
  const chaveAcesso = texto(d, 'ChaveAcesso') ?? '';
  const tipo = texto(d, 'TipoDocumento') ?? '';
  if ((tipo === 'NFSE' || tipo === 'EVENTO') && (!CHAVE.test(chaveAcesso) || !marcacaoSimples(xml) || chaveNoXml(tipo, xml) !== chaveAcesso))
    throw new Error(`documento NSU ${nsu} do ADN: o XML (${tipo}) não traz a chave de acesso informada nos metadados`);
  if (conferir && (tipo === 'NFSE' || tipo === 'EVENTO')) {
    try {
      xml = await conferir(xml, tipo === 'NFSE' ? 'NFSe' : 'evento', tipo === 'NFSE' ? 'infNFSe' : 'infEvento', false);
    } catch (e) {
      if (e instanceof AssinaturaInvalida) throw new ErroAssinatura(`documento NSU ${nsu} do ADN`, e.message, false, e);
      throw e;
    }
  }
  const doc: DocumentoDistribuido = { nsu, chaveAcesso, tipo, xml };
  const tipoEvento = texto(d, 'TipoEvento');
  if (tipoEvento) doc.tipoEvento = tipoEvento;
  const geradoEm = texto(d, 'DataHoraGeracao');
  if (geradoEm) doc.geradoEm = geradoEm;
  return doc;
}

export function criarClienteAdn(op: OpcoesAdn): ClienteAdn {
  const base = (op.url ?? ENDERECOS_ADN[op.ambiente]).replace(/\/+$/, '');
  const transporte = criarTransporte({
    tls: op.certificado.paraTls(),
    ...(op.ca ? { ca: op.ca } : {}),
    ...(op.timeoutMs ? { timeoutMs: op.timeoutMs } : {}),
    ...(op.limiteResposta ? { limiteResposta: op.limiteResposta } : {}),
  });
  const tentativas = Math.max(1, op.tentativas ?? 3);
  const espera = op.espera ?? ((n: number) => 1000 * 3 ** (n - 1));
  const conferir = criarConferencia(op.assinatura);
  const lerDocumentos = async (lista: unknown[]): Promise<DocumentoDistribuido[]> => {
    const docs: DocumentoDistribuido[] = [];
    for (const d of lista) if (d && typeof d === 'object') docs.push(await documento(d as Record<string, unknown>, conferir));
    return docs;
  };

  /** GET com repetição em falha de comunicação (consulta: sempre seguro repetir). */
  async function get(caminho: string): Promise<RespostaHttp> {
    let ultimo: ErroComunicacao | undefined;
    for (let n = 1; n <= tentativas; n++) {
      if (n > 1) await esperar(espera(n - 1));
      try {
        const r = await transporte.requisitar('GET', new URL(base + caminho));
        if (r.status >= 500 || r.status === 0) throw new ErroComunicacao(`ADN respondeu HTTP ${r.status}: ${r.texto.slice(0, 300)}`, false);
        return r;
      } catch (e) {
        if (!(e instanceof ErroComunicacao)) throw e;
        ultimo = e;
      }
    }
    throw ultimo!;
  }

  const errosDe = (r: RespostaHttp): MensagemSefin[] => {
    const m = mensagens(campo(r.json, 'Erros') ?? campo(r.json, 'erro'));
    if (m.length) return m;
    const msg = texto(r.json, 'mensagem');
    if (msg) return [{ descricao: msg }];
    const status = texto(r.json, 'StatusProcessamento');
    if (status === 'REJEICAO')
      return [{ descricao: 'ADN recusou a consulta (REJEICAO) sem listar o erro; é o que ele faz na distribuição sem cnpjConsulta nem cpfConsulta' }];
    if (r.status === 404 && !r.texto.trim()) return [{ descricao: 'rota inexistente no ADN (404 sem corpo): confira a url' }];
    return [{ descricao: `ADN respondeu HTTP ${r.status} sem mensagem de erro` }];
  };

  /**
   * "Não encontrado" de verdade: 404 com o corpo da API (StatusProcessamento
   * ou mensagem) e, se vier código, só os de "nada localizado" daquela rota.
   * Um 404 de rota inexistente vem sem corpo, e o E2241 (chave de outro
   * contribuinte) também é 404: os dois são erro, não lista vazia.
   */
  const naoEncontrado = (r: RespostaHttp, codigos: readonly string[] = []): boolean => {
    if (r.status !== 404) return false;
    if (texto(r.json, 'StatusProcessamento') !== 'NENHUM_DOCUMENTO_LOCALIZADO' && texto(r.json, 'mensagem') === undefined) return false;
    return mensagens(campo(r.json, 'Erros')).every((m) => m.codigo !== undefined && codigos.includes(m.codigo.toUpperCase()));
  };

  function inscricao(f: FiltroInscricao = {}): string {
    if (f.cnpj && f.cpf) throw new RangeError('informe cnpj ou cpf, não os dois');
    const cnpj = f.cnpj ?? (f.cpf ? undefined : op.certificado.cnpj);
    const cpf = f.cpf ?? (cnpj ? undefined : op.certificado.cpf);
    if (cnpj) {
      if (!/^\d{14}$/.test(cnpj)) throw new RangeError(`CNPJ deve ter 14 dígitos: ${cnpj}`);
      return `cnpjConsulta=${cnpj}`;
    }
    if (cpf) {
      if (!/^\d{11}$/.test(cpf)) throw new RangeError(`CPF deve ter 11 dígitos: ${cpf}`);
      return `cpfConsulta=${cpf}`;
    }
    return '';
  }

  async function distribuir(nsu: number, opcoes: FiltroInscricao & { lote?: boolean } = {}): Promise<Lote> {
    if (!Number.isSafeInteger(nsu) || nsu < 0) throw new RangeError(`NSU inválido: ${nsu}`);
    const q = [inscricao(opcoes), `lote=${opcoes.lote ?? true}`].filter(Boolean).join('&');
    const r = await get(`/contribuintes/DFe/${nsu}?${q}`);
    const status = texto(r.json, 'StatusProcessamento');
    const tipoConsulta = texto(r.json, 'TipoConsulta');
    const alertas = mensagens(campo(r.json, 'Alertas'));
    const base: Omit<Lote, 'documentos' | 'ultimoNsu' | 'fim'> = { alertas, ...(tipoConsulta ? { tipoConsulta } : {}) };
    if (naoEncontrado(r, ['E2220', 'E2230']) || (r.status === 200 && status === 'NENHUM_DOCUMENTO_LOCALIZADO')) return { ...base, documentos: [], ultimoNsu: nsu, fim: true };
    const lista = campo(r.json, 'LoteDFe');
    if (r.status !== 200 || !Array.isArray(lista)) throw new ErroSefin('distribuição', r.status, errosDe(r), r.texto);
    const documentos = await lerDocumentos(lista);
    const ultimoNsu = documentos.reduce((m, d) => Math.max(m, d.nsu), nsu);
    return { ...base, documentos, ultimoNsu, fim: documentos.length === 0 };
  }

  async function* documentos(desdeNsu: number, opcoes: FiltroInscricao = {}): AsyncGenerator<DocumentoDistribuido, void, undefined> {
    let nsu = desdeNsu;
    for (;;) {
      const lote = await distribuir(nsu, { ...opcoes, lote: true });
      for (const d of lote.documentos) yield d;
      // Sem avanço (lote vazio ou NSU repetido): parar, para não girar em falso.
      if (lote.fim || lote.ultimoNsu <= nsu) return;
      nsu = lote.ultimoNsu;
    }
  }

  async function primeiroNsu(dia: Date | string, opcoes: FiltroInscricao = {}): Promise<number | null> {
    const q = inscricao(opcoes);
    const r = await get(`/contribuintes/DFe/PrimeiroNSU/${data(dia)}${q ? `?${q}` : ''}`);
    if (naoEncontrado(r)) return null;
    const n = Number(campo(r.json, 'PrimeiroNSU'));
    if (r.status !== 200 || !Number.isSafeInteger(n)) throw new ErroSefin('consulta do primeiro NSU', r.status, errosDe(r), r.texto);
    return n;
  }

  async function eventosDaNfse(chaveAcesso: string): Promise<DocumentoDistribuido[]> {
    if (!CHAVE.test(chaveAcesso)) throw new RangeError(`chave de acesso fora do formato: ${chaveAcesso}`);
    const r = await get(`/contribuintes/NFSe/${chaveAcesso}/Eventos`);
    if (naoEncontrado(r, ['E2240'])) return [];
    const lista = campo(r.json, 'LoteDFe');
    if (r.status !== 200 || !Array.isArray(lista)) throw new ErroSefin('consulta de eventos no ADN', r.status, errosDe(r), r.texto);
    const docs = await lerDocumentos(lista);
    const alheio = docs.find((d) => d.chaveAcesso !== chaveAcesso);
    if (alheio) throw new Error(`documento NSU ${alheio.nsu} do ADN é de outra chave de acesso, não da consultada`);
    return docs;
  }

  /** Parametrização: 404 com "mensagem" = não parametrizado (null); 400 traz o motivo em "mensagem". */
  async function param(caminho: string, chave: string): Promise<unknown> {
    const r = await get(`/parametrizacao${caminho}`);
    if (naoEncontrado(r)) return null;
    if (r.status !== 200 || !r.json) throw new ErroSefin('consulta de parâmetros municipais', r.status, errosDe(r), r.texto);
    return campo(r.json, chave) ?? null;
  }

  const aliquotas = (v: unknown, servico: string): AliquotaMunicipal[] => {
    const lista = v && typeof v === 'object' ? (v as Record<string, unknown>)[servico] : undefined;
    return (Array.isArray(lista) ? lista : []).map((a: Record<string, unknown>) => ({
      incidencia: String(campo(a, 'Incidencia') ?? ''),
      aliquota: Number(campo(a, 'Aliq')),
      inicio: String(campo(a, 'DtIni') ?? ''),
      fim: (campo(a, 'DtFim') as string | null | undefined) ?? null,
    }));
  };

  const parametros: ParametrosMunicipais = {
    convenio: async (m) => (await param(`/${municipio(m)}/convenio`, 'parametrosConvenio')) as Record<string, unknown> | null,
    aliquota: async (m, s, c) => {
      const cod = codigoServico(s);
      return aliquotas(await param(`/${municipio(m)}/${cod}/${data(c)}/aliquota`, 'aliquotas'), cod);
    },
    historicoAliquotas: async (m, s) => {
      const cod = codigoServico(s);
      return aliquotas(await param(`/${municipio(m)}/${cod}/historicoaliquotas`, 'aliquotas'), cod);
    },
    servicos: async (m, c) => ((await param(`/${municipio(m)}/${data(c)}/servicos`, 'servicos')) as ServicoMunicipal[] | null) ?? [],
    retencoes: async (m, c) => (await param(`/${municipio(m)}/${data(c)}/retencoes`, 'retencoes')) as Record<string, unknown> | null,
    regimesEspeciais: async (m, s, c) =>
      (await param(`/${municipio(m)}/${codigoServico(s)}/${data(c)}/regimes_especiais`, 'regimesEspeciais')) as Record<string, unknown> | null,
    beneficio: async (m, n, c) => {
      // Como o real: "O número do benefício deve ser composto por 11 dígitos."
      if (!/^\d{11}$/.test(n)) throw new RangeError(`número de benefício deve ter 11 dígitos: ${n}`);
      return (await param(`/${municipio(m)}/${n}/${data(c)}/beneficio`, 'beneficio')) as Record<string, unknown> | null;
    },
  };

  return { distribuir, documentos, primeiroNsu, eventosDaNfse, parametros, fechar: transporte.fechar };
}
