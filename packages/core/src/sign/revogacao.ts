/**
 * Revogação dos certificados que assinaram uma resposta da SEFIN ou do ADN,
 * sem dependências: OCSP (RFC 6960, endereço no Authority Information Access
 * do certificado) e LCR (RFC 5280, endereço no CRL Distribution Points).
 *
 * Só é carregado quando `assinatura.revogacao` está ligada, e falha fechada:
 * sem uma resposta válida de alguma das fontes, a conferência falha. Roda
 * depois da cadeia conferida, então os endereços consultados vêm de
 * certificados já validados até a raiz.
 *
 * Fica de fora o que a ICP-Brasil não usa para a SEFIN: LCR delta, LCR
 * indireta e pontos de distribuição parciais (com `reasons` ou `cRLIssuer`).
 * Uma LCR com extensão crítica desconhecida é recusada.
 */
import { createHash, randomBytes, verify, X509Certificate } from 'node:crypto';
import * as der from '../cert/der.ts';
import { AssinaturaInvalida } from './verificar.ts';

export type FonteRevogacao = 'ocsp' | 'lcr';

/**
 * Busca um endereço de OCSP ou de LCR. Sem `pedido`, GET (LCR); com, POST do
 * corpo (OCSP). Devolve o corpo da resposta. Para proxy, cache próprio ou testes.
 */
export type BuscarRevogacao = (url: string, pedido?: { tipo: string; corpo: Uint8Array }) => Promise<Uint8Array>;

export interface OpcoesRevogacao {
  /**
   * Fontes, na ordem em que são tentadas. Padrão: a LCR e, se ela falhar, o
   * OCSP. A LCR vem primeiro porque é uma só por AC (o cache serve a todos os
   * certificados dela) e porque o OCSP do SERPRO respondeu `unauthorized` a
   * qualquer pedido em 22/12/2026, inclusive do OpenSSL.
   */
  fontes?: readonly FonteRevogacao[];
  /** Tempo máximo de cada consulta. Padrão: 5 s. */
  timeoutMs?: number;
  /** Troca o `fetch` usado nas consultas. */
  buscar?: BuscarRevogacao;
}

/** Confere a cadeia (folha primeiro, raiz por último) na data dada. Lança `AssinaturaInvalida`. */
export type ConferirRevogacao = (cadeia: readonly X509Certificate[], data: Date) => Promise<void>;

const OID = {
  sha1: '1.3.14.3.2.26',
  ocsp: '1.3.6.1.5.5.7.48.1',
  ocspBasico: '1.3.6.1.5.5.7.48.1.1',
  ocspNonce: '1.3.6.1.5.5.7.48.1.2',
  ocspSigning: '1.3.6.1.5.5.7.3.9',
  aia: '1.3.6.1.5.5.7.1.1',
  lcrPontos: '2.5.29.31',
  lcrNumero: '2.5.29.20',
  chaveDaAc: '2.5.29.35',
} as const;

/** Algoritmo de assinatura (OID) → hash para o `crypto.verify`. RSA PKCS#1 v1.5 e ECDSA. */
const HASH: Record<string, string> = {
  '1.2.840.113549.1.1.5': 'sha1',
  '1.2.840.113549.1.1.11': 'sha256',
  '1.2.840.113549.1.1.12': 'sha384',
  '1.2.840.113549.1.1.13': 'sha512',
  '1.2.840.10045.4.3.2': 'sha256',
  '1.2.840.10045.4.3.3': 'sha384',
  '1.2.840.10045.4.3.4': 'sha512',
};

/** Folga de relógio entre nós e quem responde. */
const FOLGA_MS = 5 * 60_000;
/** Por quanto tempo uma resposta vale no cache, no máximo (e sem `nextUpdate`). */
const CACHE_MAX_MS = 24 * 3600_000;
const CACHE_SEM_PROXIMA_MS = 3600_000;
/** Idade máxima de uma resposta OCSP que não devolve o nonce do pedido (contra repetição). */
const JANELA_SEM_NONCE_MS = 24 * 3600_000;
const LIMITE_OCSP = 1024 * 1024;
/**
 * A LCR da AC da SEFIN tinha 11 KB em 22/12/2026. Consultas simultâneas ao
 * mesmo endereço compartilham uma busca só (cache de promessas), então o pico
 * de memória é este limite por ponto de distribuição.
 */
const LIMITE_LCR = 4 * 1024 * 1024;

class Falha extends Error {}
const falha = (motivo: string): never => {
  throw new Falha(motivo);
};

// ---- leitura de certificados ----

interface Certificado {
  x509: X509Certificate;
  nome: string;
  /** Conteúdo do INTEGER do número de série. */
  serial: Uint8Array;
  emissorDn: Uint8Array;
  titularDn: Uint8Array;
  /** Bits da chave pública (o conteúdo do BIT STRING, sem o byte de bits sobrando). */
  chave: Uint8Array;
  ocsp: string[];
  lcr: string[];
}

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
/** Número de série sem os zeros à esquerda, em hex: a chave de comparação. */
const serialHex = (b: Uint8Array) => hex(b).replace(/^(00)+(?=.)/, '');
const iguais = (a: Uint8Array, b: Uint8Array) => a.length === b.length && Buffer.from(a).equals(Buffer.from(b));
const cn = (c: X509Certificate) => /CN=([^\n]+)/.exec(c.subject)?.[1] ?? c.subject;
const http = (u: string) => /^https?:\/\//i.test(u);

function uris(nomes: der.Node[]): string[] {
  // GeneralName uniformResourceIdentifier: [6] IA5String.
  return nomes.filter((n) => n.tag === 0x86).map((n) => Buffer.from(n.content).toString('latin1')).filter(http);
}

function lerCertificado(x509: X509Certificate): Certificado {
  const cert = der.seq(der.parse(x509.raw), 'certificado');
  const tbs = der.seq(cert[0], 'tbsCertificate');
  const i = der.isContext(tbs[0], 0) ? 1 : 0;
  const serial = der.expect(tbs[i], der.TAG.INTEGER, 'número de série').content;
  const spki = der.seq(tbs[i + 5], 'chave pública');
  const bits = der.expect(spki[1], der.TAG.BIT_STRING, 'chave pública').content;
  const c: Certificado = {
    x509,
    nome: cn(x509),
    serial,
    emissorDn: der.raw(der.expect(tbs[i + 2], der.TAG.SEQUENCE, 'emissor')),
    titularDn: der.raw(der.expect(tbs[i + 4], der.TAG.SEQUENCE, 'titular')),
    chave: bits.subarray(1),
    ocsp: [],
    lcr: [],
  };
  const ext = tbs.slice(i + 6).find((n) => der.isContext(n, 3));
  for (const e of ext ? der.seq(der.children(ext)[0], 'extensões') : []) {
    const campos = der.seq(e, 'extensão');
    const id = der.oid(campos[0]);
    const valor = der.parse(der.octets(campos.at(-1), 'valor da extensão'));
    if (id === OID.aia) {
      for (const d of der.seq(valor, 'AIA')) {
        const [metodo, local] = der.seq(d, 'AccessDescription');
        if (der.oid(metodo) === OID.ocsp && local) c.ocsp.push(...uris([local]));
      }
    } else if (id === OID.lcrPontos) {
      for (const p of der.seq(valor, 'CRL Distribution Points')) {
        const partes = der.children(p);
        // Só os pontos que entregam a LCR completa da própria AC: sem `reasons` [1] nem `cRLIssuer` [2].
        if (partes.some((n) => der.isContext(n, 1) || der.isContext(n, 2))) continue;
        const nome = partes.find((n) => der.isContext(n, 0));
        const completo = nome && der.children(nome).find((n) => der.isContext(n, 0));
        if (completo) c.lcr.push(...uris(der.children(completo)));
      }
    }
  }
  return c;
}

// ---- DER mínimo para escrever o pedido OCSP ----

function tlv(tag: number, ...partes: Uint8Array[]): Uint8Array {
  const corpo = Buffer.concat(partes);
  const n = corpo.length;
  const tam = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 0xff] : [0x83, n >> 16, (n >> 8) & 0xff, n & 0xff];
  return Buffer.concat([Uint8Array.of(tag, ...tam), corpo]);
}
const SHA1_ALG = tlv(0x30, Uint8Array.of(0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a), Uint8Array.of(0x05, 0x00));
const OID_NONCE = Uint8Array.of(0x06, 0x09, 0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x30, 0x01, 0x02);
const sha1 = (b: Uint8Array) => createHash('sha1').update(b).digest();

interface IdOcsp {
  nome: Uint8Array;
  chave: Uint8Array;
  serial: Uint8Array;
}

function pedidoOcsp(id: IdOcsp, nonce: Uint8Array): Uint8Array {
  const certId = tlv(0x30, SHA1_ALG, tlv(0x04, sha1(id.nome)), tlv(0x04, sha1(id.chave)), tlv(0x02, id.serial));
  const extensoes = tlv(0xa2, tlv(0x30, tlv(0x30, OID_NONCE, tlv(0x04, tlv(0x04, nonce)))));
  return tlv(0x30, tlv(0x30, tlv(0x30, tlv(0x30, certId)), extensoes));
}

// ---- datas ----

function data(n: der.Node | undefined, oque: string): Date {
  if (!n || (n.tag !== 0x17 && n.tag !== 0x18)) return falha(`${oque}: data ausente`);
  const s = Buffer.from(n.content).toString('latin1');
  const m = n.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s) : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/.exec(s);
  if (!m) return falha(`${oque}: data em formato inesperado`);
  let ano = Number(m[1]);
  if (n.tag === 0x17) ano += ano >= 50 ? 1900 : 2000;
  return new Date(Date.UTC(ano, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
}

function assinaturaConfere(tbs: der.Node, algoritmo: der.Node | undefined, valor: der.Node | undefined, chave: X509Certificate, oque: string): void {
  const hash = HASH[der.oid(der.seq(algoritmo, 'algoritmo')[0])];
  if (!hash) falha(`${oque}: algoritmo de assinatura não suportado`);
  const bits = der.expect(valor, der.TAG.BIT_STRING, 'assinatura').content.subarray(1);
  if (!verify(hash!, der.raw(tbs), chave.publicKey, bits)) falha(`${oque}: a assinatura não confere`);
}

const validoEm = (c: X509Certificate, d: Date) => new Date(c.validFrom) <= d && d <= new Date(c.validTo);

// ---- OCSP ----

interface Situacao {
  /** Data da revogação, ou null se o certificado está em ordem. */
  revogadoEm: Date | null;
  /** Até quando a resposta pode ser reaproveitada. */
  ate: number;
}

function lerOcsp(bytes: Uint8Array, id: IdOcsp, emissor: X509Certificate, nonce: Uint8Array, agora: number): Situacao {
  const resp = der.seq(der.parse(bytes), 'resposta OCSP');
  const estado = resp[0];
  if (!estado || estado.tag !== 0x0a || estado.content.length !== 1) falha('resposta OCSP sem estado');
  if (estado!.content[0] !== 0) falha(`o OCSP recusou o pedido (estado ${estado!.content[0]})`);
  if (!der.isContext(resp[1], 0)) falha('resposta OCSP sem corpo');
  const [tipo, corpo] = der.seq(der.children(resp[1]!)[0], 'responseBytes');
  if (der.oid(tipo) !== OID.ocspBasico) falha('resposta OCSP de tipo desconhecido');
  const basica = der.seq(der.parse(der.octets(corpo)), 'BasicOCSPResponse');
  const dados = der.expect(basica[0], der.TAG.SEQUENCE, 'ResponseData');
  const campos = der.children(dados);
  let i = der.isContext(campos[0], 0) ? 1 : 0;
  const quem = campos[i++];
  i++; // producedAt
  const respostas = der.seq(campos[i++], 'respostas');
  const exts = campos.slice(i).find((n) => der.isContext(n, 1));

  // Quem assinou: a própria AC ou um respondedor que ela autorizou (OCSPSigning).
  const anexos = der.isContext(basica[3], 0) ? der.seq(der.children(basica[3])[0], 'certificados').map((n) => new X509Certificate(der.raw(n))) : [];
  const confere = (c: X509Certificate): boolean => {
    if (!quem) return false;
    if (der.isContext(quem, 1)) return iguais(der.raw(der.children(quem)[0]!), lerCertificado(c).titularDn);
    if (der.isContext(quem, 2)) return iguais(der.octets(der.children(quem)[0]), sha1(lerCertificado(c).chave));
    return false;
  };
  let signatario: X509Certificate | undefined;
  if (confere(emissor)) signatario = emissor;
  else {
    const delegado = anexos.find(confere);
    if (!delegado) falha('a resposta OCSP não é da AC nem de um respondedor dela');
    if (!delegado!.checkIssued(emissor) || !delegado!.verify(emissor.publicKey)) falha('o respondedor OCSP não foi emitido pela AC do certificado');
    if (!(delegado!.keyUsage ?? []).includes(OID.ocspSigning)) falha('o respondedor OCSP não tem autorização para assinar respostas (OCSPSigning)');
    if (!validoEm(delegado!, new Date(agora))) falha('o certificado do respondedor OCSP está fora da validade');
    signatario = delegado;
  }
  assinaturaConfere(dados, basica[1], basica[2], signatario!, 'resposta OCSP');

  // Com nonce, tem de ser o do pedido. Sem (respondedores que pré-assinam, a
  // maioria, não o devolvem), a resposta pode ser repetida por quem está no
  // caminho: só vale se for recente (JANELA_SEM_NONCE_MS), e o cache não passa disso.
  let comNonce = false;
  if (exts) {
    for (const e of der.seq(der.children(exts)[0], 'extensões')) {
      const [eid, ...resto] = der.seq(e, 'extensão');
      if (der.oid(eid) !== OID.ocspNonce) continue;
      const v = der.octets(resto.at(-1));
      // O nonce vem como OCTET STRING dentro do valor; alguns respondedores mandam os bytes crus.
      let devolvido: Uint8Array = v;
      try {
        devolvido = der.octets(der.parse(v));
      } catch {
        /* bytes crus */
      }
      if (!iguais(devolvido, nonce)) falha('o nonce da resposta OCSP não é o do pedido');
      comNonce = true;
    }
  }

  for (const r of respostas) {
    const [certId, situacao, ...depois] = der.seq(r, 'SingleResponse');
    const [alg, nome, chave, serial] = der.seq(certId, 'CertID');
    if (der.oid(der.seq(alg, 'algoritmo')[0]) !== OID.sha1) continue;
    if (!iguais(der.octets(nome), sha1(id.nome)) || !iguais(der.octets(chave), sha1(id.chave))) continue;
    if (serialHex(der.expect(serial, der.TAG.INTEGER, 'serial').content) !== serialHex(id.serial)) continue;
    const desde = data(depois[0], 'thisUpdate').getTime();
    const proxima = der.isContext(depois[1], 0) ? data(der.children(depois[1])[0], 'nextUpdate').getTime() : undefined;
    if (desde > agora + FOLGA_MS) falha('resposta OCSP com data no futuro');
    if (proxima !== undefined && agora > proxima + FOLGA_MS) falha('resposta OCSP vencida');
    if (proxima === undefined && agora - desde > CACHE_MAX_MS) falha('resposta OCSP antiga demais');
    if (!comNonce && agora - desde > JANELA_SEM_NONCE_MS) falha('resposta OCSP sem nonce e antiga demais (thisUpdate há mais de 24 h)');
    const ate = Math.min(proxima ?? agora + CACHE_SEM_PROXIMA_MS, agora + CACHE_MAX_MS, comNonce ? Infinity : desde + JANELA_SEM_NONCE_MS);
    if (!situacao) return falha('resposta OCSP sem situação');
    if (situacao.tag === 0x80) return { revogadoEm: null, ate };
    if (situacao.tag === 0xa1) return { revogadoEm: data(der.children(situacao)[0], 'revocationTime'), ate };
    return falha('o OCSP não conhece o certificado (unknown)');
  }
  return falha('a resposta OCSP não traz o certificado consultado');
}

// ---- LCR ----

interface Lcr {
  revogados: Map<string, Date>;
  ate: number;
}

function lerLcr(bytes: Uint8Array, emissor: Certificado, agora: number): Lcr {
  const lista = der.seq(der.parse(bytes), 'LCR');
  const tbs = der.expect(lista[0], der.TAG.SEQUENCE, 'tbsCertList');
  assinaturaConfere(tbs, lista[1], lista[2], emissor.x509, 'LCR');
  const campos = der.children(tbs);
  let i = campos[0]?.tag === der.TAG.INTEGER ? 1 : 0;
  i++; // algoritmo
  const de = campos[i++];
  if (!de || !iguais(der.raw(de), emissor.titularDn)) falha('a LCR não é da AC do certificado');
  const desde = data(campos[i++], 'thisUpdate').getTime();
  const prox = campos[i];
  if (!prox || (prox.tag !== 0x17 && prox.tag !== 0x18)) return falha('LCR sem nextUpdate');
  const proxima = data(prox, 'nextUpdate').getTime();
  i++;
  if (desde > agora + FOLGA_MS) falha('LCR com data no futuro');
  if (agora > proxima + FOLGA_MS) falha('LCR vencida');
  const revogados = new Map<string, Date>();
  for (const n of campos.slice(i)) {
    if (n.tag === der.TAG.SEQUENCE) {
      for (const entrada of der.children(n)) {
        const [serial, quando, exts] = der.seq(entrada, 'certificado revogado');
        if (exts) for (const e of der.seq(exts, 'extensões da entrada')) critica(e, []);
        revogados.set(serialHex(der.expect(serial, der.TAG.INTEGER, 'serial').content), data(quando, 'revocationDate'));
      }
    } else if (der.isContext(n, 0)) {
      for (const e of der.seq(der.children(n)[0], 'extensões da LCR')) critica(e, [OID.lcrNumero, OID.chaveDaAc]);
    }
  }
  return { revogados, ate: Math.min(proxima, agora + CACHE_MAX_MS) };
}

/** Recusa extensão crítica fora das conhecidas (LCR delta, indireta, parcial). */
function critica(e: der.Node, conhecidas: readonly string[]): void {
  const [id, talvez] = der.seq(e, 'extensão');
  const ehCritica = talvez?.tag === der.TAG.BOOLEAN && talvez.content[0] !== 0;
  if (ehCritica && !conhecidas.includes(der.oid(id))) falha(`LCR com extensão crítica não suportada (${der.oid(id)})`);
}

// ---- busca e cache ----

async function lerLimitado(r: Response, limite: number): Promise<Uint8Array> {
  const declarado = Number(r.headers.get('content-length') ?? 0);
  if (declarado > limite) falha('resposta grande demais');
  const partes: Uint8Array[] = [];
  let total = 0;
  if (!r.body) return new Uint8Array();
  for await (const p of r.body) {
    total += p.length;
    if (total > limite) falha('resposta grande demais');
    partes.push(p);
  }
  return Buffer.concat(partes);
}

/** O `fetch` padrão (exportado para os testes; não faz parte da API). */
export function buscarPadrao(timeoutMs: number): BuscarRevogacao {
  return async (url, pedido) => {
    const r = await fetch(url, {
      method: pedido ? 'POST' : 'GET',
      ...(pedido ? { body: new Uint8Array(pedido.corpo), headers: { 'content-type': pedido.tipo, accept: 'application/ocsp-response' } } : {}),
      signal: AbortSignal.timeout(timeoutMs),
      // Redirecionamento é recusado: num endereço http, quem está no caminho
      // poderia mandar a consulta a um serviço interno. Os repositórios do
      // SERPRO e do ITI respondem direto (22/12/2026); para outro caso, `buscar`.
      redirect: 'error',
    });
    if (!r.ok) falha(`HTTP ${r.status}`);
    return lerLimitado(r, pedido ? LIMITE_OCSP : LIMITE_LCR);
  };
}

const LIMITE_CACHE = 256;
function guardar<V>(m: Map<string, V>, k: string, v: V): void {
  if (m.size >= LIMITE_CACHE) m.delete(m.keys().next().value!);
  m.set(k, v);
}

export function criarRevogacao(op: OpcoesRevogacao = {}): ConferirRevogacao {
  const fontes = op.fontes ?? ['lcr', 'ocsp'];
  if (!fontes.length || fontes.some((f) => f !== 'ocsp' && f !== 'lcr')) throw new TypeError("revogacao.fontes: use 'ocsp' e/ou 'lcr'");
  const buscar = op.buscar ?? buscarPadrao(op.timeoutMs ?? 5000);
  const situacoes = new Map<string, Promise<Situacao>>();
  const lcrs = new Map<string, Promise<Lcr>>();

  async function viaOcsp(c: Certificado, emissor: Certificado): Promise<Situacao> {
    const id: IdOcsp = { nome: c.emissorDn, chave: emissor.chave, serial: c.serial };
    const erros: string[] = [];
    for (const url of c.ocsp) {
      try {
        const nonce = randomBytes(16);
        const bytes = await buscar(url, { tipo: 'application/ocsp-request', corpo: pedidoOcsp(id, nonce) });
        return lerOcsp(bytes, id, emissor.x509, nonce, Date.now());
      } catch (e) {
        erros.push(e instanceof Error ? e.message : String(e));
      }
    }
    return falha(c.ocsp.length ? `OCSP: ${erros.join('; ')}` : 'OCSP: o certificado não traz endereço');
  }

  /** A LCR do endereço, do cache enquanto vale; vencida ou com erro, busca de novo. */
  async function obterLcr(url: string, emissor: Certificado): Promise<Lcr> {
    // A LCR guardada foi conferida com a chave desta AC: a chave entra na identidade.
    const chave = `${url}\n${hex(emissor.titularDn)}\n${hex(sha1(emissor.chave))}`;
    const guardada = lcrs.get(chave);
    if (guardada) {
      try {
        const l = await guardada;
        if (l.ate >= Date.now()) return l;
      } catch {
        /* busca de novo */
      }
      if (lcrs.get(chave) === guardada) lcrs.delete(chave);
    }
    const p = buscar(url).then((b) => lerLcr(b, emissor, Date.now()));
    guardar(lcrs, chave, p);
    try {
      return await p;
    } catch (e) {
      if (lcrs.get(chave) === p) lcrs.delete(chave);
      throw e;
    }
  }

  async function viaLcr(c: Certificado, emissor: Certificado): Promise<Situacao> {
    const erros: string[] = [];
    for (const url of c.lcr) {
      try {
        const lcr = await obterLcr(url, emissor);
        return { revogadoEm: lcr.revogados.get(serialHex(c.serial)) ?? null, ate: lcr.ate };
      } catch (e) {
        erros.push(e instanceof Error ? e.message : String(e));
      }
    }
    return falha(c.lcr.length ? `LCR: ${erros.join('; ')}` : 'LCR: o certificado não traz endereço');
  }

  async function consultar(c: Certificado, emissor: Certificado): Promise<Situacao> {
    const erros: string[] = [];
    for (const f of fontes) {
      try {
        return await (f === 'ocsp' ? viaOcsp(c, emissor) : viaLcr(c, emissor));
      } catch (e) {
        erros.push(e instanceof Error ? e.message : String(e));
      }
    }
    return falha(erros.join(' | '));
  }

  return async (cadeia, em) => {
    const lidos = cadeia.map(lerCertificado);
    // A raiz (a última) é âncora: não tem quem a revogue.
    for (let k = 0; k < lidos.length - 1; k++) {
      const c = lidos[k]!;
      const emissor = lidos[k + 1]!;
      // Emissor pela chave pública, não só pelo DN: duas AC com o mesmo nome não se misturam.
      const chave = `${hex(sha1(emissor.chave))}\n${hex(c.emissorDn)}\n${serialHex(c.serial)}`;
      let p = situacoes.get(chave);
      const vencida = (s: Situacao) => s.ate < Date.now();
      try {
        if (p && vencida(await p)) p = undefined;
      } catch {
        p = undefined;
      }
      if (!p) {
        p = consultar(c, emissor);
        guardar(situacoes, chave, p);
        // Falha não fica no cache: a próxima conferência tenta de novo.
        p.catch(() => situacoes.get(chave) === p && situacoes.delete(chave));
      }
      let s: Situacao;
      try {
        s = await p;
      } catch (e) {
        throw new AssinaturaInvalida(`não foi possível conferir a revogação de ${c.nome}: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (s.revogadoEm && s.revogadoEm <= em) throw new AssinaturaInvalida(`certificado revogado em ${s.revogadoEm.toISOString()}: ${c.nome}`);
    }
  };
}
