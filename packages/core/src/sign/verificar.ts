/**
 * Verificação da assinatura que a SEFIN põe na NFS-e e nos eventos, sobre
 * node:crypto. A estrutura é conferida de forma estrita, para não abrir brecha
 * de "signature wrapping": a Reference tem de apontar para o elemento inf* que
 * é o primeiro filho da raiz (o mesmo que o cliente lê), a Signature tem de ser
 * a irmã seguinte e não pode haver mais nada na raiz. Assim, tudo o que o
 * documento diz está dentro do que foi assinado.
 *
 * Como a SEFIN assina hoje (produção restrita, 21/12/2026): RSA-SHA256, digest
 * SHA-256, C14N exclusiva "com comentários", certificado ICP-Brasil de aplicação
 * emitido pela AC SERPRO Final SSL, com CN no domínio nfse.gov.br.
 */
import { hash, verify, X509Certificate } from 'node:crypto';
import { atributo, canonicalizar, elementos, lerXml, textoDe, type Elemento } from '../xml/c14n.ts';
import { DSIG_NS } from './xmldsig.ts';

const NFSE_NS = 'http://www.sped.fazenda.gov.br/nfse';
/** Canonicalizações aceitas → exclusiva? Sem comentários no XML (o leitor recusa), "com" e "sem" dão o mesmo. */
const C14N: Record<string, boolean> = {
  'http://www.w3.org/TR/2001/REC-xml-c14n-20010315': false,
  'http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments': false,
  'http://www.w3.org/2001/10/xml-exc-c14n#': true,
  'http://www.w3.org/2001/10/xml-exc-c14n#WithComments': true,
};
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature';
const RSA_SHA256 = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
const SHA256 = 'http://www.w3.org/2001/04/xmlenc#sha256';

export interface Confianca {
  raizes: readonly X509Certificate[];
  intermediarias: readonly X509Certificate[];
  /** Aceita (true) ou não o titular do certificado que assinou. */
  titular: (certificado: X509Certificate) => boolean;
}

/** O documento assinado, já conferido. */
export interface Assinado {
  certificado: X509Certificate;
  /** Cadeia conferida, da folha à raiz. */
  cadeia: readonly X509Certificate[];
  /** Data em que a validade foi avaliada (o `dhProc` ou agora). */
  data: Date;
  /** O elemento inf* (infNFSe, infEvento), lido do XML. */
  elemento: Elemento;
}

/** Falha na conferência, com o motivo em pt-BR. */
export class AssinaturaInvalida extends Error {
  override readonly name = 'AssinaturaInvalida';
}

const falha = (motivo: string): never => {
  throw new AssinaturaInvalida(motivo);
};

/** Os filhos elemento, exigindo que o texto entre eles seja só espaço. */
function filhosEstritos(e: Elemento): Elemento[] {
  for (const f of e.filhos) if (typeof f === 'string' && !/^[ \t\n]*$/.test(f)) falha(`texto solto em <${e.nome}>`);
  return elementos(e);
}

/** Os filhos elemento com exatamente estes nomes, nesta ordem. */
function sequencia(e: Elemento, nomes: readonly string[]): Elemento[] {
  const f = filhosEstritos(e);
  if (f.length !== nomes.length || f.some((x, i) => x.nome !== nomes[i])) falha(`<${e.nome}> fora da estrutura esperada (${nomes.join(', ')})`);
  return f;
}

function algoritmo(e: Elemento, aceitos: Record<string, boolean> | string): boolean {
  const a = atributo(e, 'Algorithm') ?? '';
  const ok = typeof aceitos === 'string' ? a === aceitos : Object.hasOwn(aceitos, a);
  // Sem filhos: recusa, por exemplo, InclusiveNamespaces, que mudaria a forma canônica.
  if (!ok || e.atributos.length !== 1 || filhosEstritos(e).length) falha(`algoritmo não aceito em <${e.nome}>: ${a.slice(0, 100)}`);
  return typeof aceitos === 'string' || aceitos[a]!;
}

const base64 = (e: Elemento): Buffer => {
  const t = (textoDe(e) ?? '').replace(/[ \t\n]/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(t)) falha(`<${e.nome}> sem base64 válido`);
  return Buffer.from(t, 'base64');
};

/**
 * Data de referência para a validade da cadeia: com `dhProc`, a data de
 * processamento declarada no documento (se não for futura), senão agora.
 */
function dataDe(inf: Elemento, agora: Date, dhProc: boolean): Date {
  if (!dhProc) return agora;
  const dh = elementos(inf).find((x) => x.nome === 'dhProc');
  const t = dh ? Date.parse(textoDe(dh) ?? '') : NaN;
  // Documento antigo (distribuição do ADN) foi assinado com certificado que já venceu: vale a data do processamento.
  return Number.isFinite(t) && t <= agora.getTime() + 300_000 ? new Date(t) : agora;
}

const vale = (c: X509Certificate, em: Date) => new Date(c.validFrom) <= em && em <= new Date(c.validTo);

/** Cadeias já conferidas (assinaturas dos certificados), pela impressão digital do certificado do signatário. */
const cadeias = new Map<string, X509Certificate[]>();

function cadeia(folha: X509Certificate, extras: readonly X509Certificate[], confianca: Confianca): X509Certificate[] {
  const chave = folha.fingerprint256 + '|' + confianca.raizes.map((r) => r.fingerprint256).join(',');
  const pronta = cadeias.get(chave);
  if (pronta) return pronta;
  const raizes = new Set(confianca.raizes.map((r) => r.fingerprint256));
  const candidatas = [...confianca.raizes, ...confianca.intermediarias, ...extras];
  const caminho = [folha];
  for (let atual = folha; !raizes.has(atual.fingerprint256); ) {
    if (caminho.length > 6) falha('cadeia do certificado longa demais');
    const emissor = candidatas.find((c) => c.ca && !caminho.includes(c) && atual.checkIssued(c) && atual.verify(c.publicKey));
    if (!emissor) falha(`o certificado que assinou (emitido por ${/CN=([^\n]+)/.exec(atual.issuer)?.[1] ?? atual.issuer}) não chega a uma raiz confiável`);
    caminho.push(emissor!);
    atual = emissor!;
  }
  if (cadeias.size >= 32) cadeias.clear();
  cadeias.set(chave, caminho);
  return caminho;
}

export interface OpcoesVerificacao {
  agora?: Date;
  /**
   * Avaliar a validade dos certificados na data de processamento do documento
   * (`dhProc`) em vez de agora. Necessário para documentos antigos (consulta,
   * ADN), assinados com certificado que já venceu; a data é a declarada pelo
   * próprio documento, então não protege contra chave vazada depois de vencida.
   */
  naDataDoProcessamento?: boolean;
}

/**
 * Confere a assinatura de `<raiz><inf Id="..."/><Signature/></raiz>`.
 * Devolve o certificado do signatário e o elemento assinado; lança
 * `AssinaturaInvalida` com o motivo.
 */
export function verificarAssinatura(xml: string, raiz: string, inf: string, confianca: Confianca, op: OpcoesVerificacao = {}): Assinado {
  try {
    return verificar(xml, raiz, inf, confianca, op);
  } catch (e) {
    // Qualquer falha (canonicalização, certificado malformado, chave estranha) é assinatura que não confere:
    // nunca um Error comum, que esconderia o `enviado` da emissão.
    if (e instanceof AssinaturaInvalida) throw e;
    throw new AssinaturaInvalida(`falha ao conferir: ${(e as Error)?.message ?? String(e)}`, { cause: e });
  }
}

function verificar(xml: string, raiz: string, inf: string, confianca: Confianca, op: OpcoesVerificacao): Assinado {
  const agora = op.agora ?? new Date();
  let doc: Elemento;
  try {
    doc = lerXml(xml);
  } catch (e) {
    return falha(`XML ilegível: ${(e as Error).message}`);
  }
  if (doc.nome !== raiz || atributo(doc, 'xmlns') !== NFSE_NS) falha(`raiz diferente de <${raiz} xmlns="${NFSE_NS}">`);
  const [el, sig] = sequencia(doc, [inf, 'Signature']) as [Elemento, Elemento];
  const id = atributo(el, 'Id');
  if (!id) falha(`<${inf}> sem Id`);
  // A raiz fica fora do que foi assinado: só xmlns e versao, e a versao amarrada à do
  // documento embutido (DPS ou pedido de evento), que está dentro da assinatura.
  if (doc.atributos.some(([k]) => k !== 'xmlns' && k !== 'versao')) falha(`atributos não assinados na raiz <${raiz}>`);
  const versao = atributo(doc, 'versao');
  if (versao !== undefined) {
    const embutido = elementos(el).find((x) => x.nome === 'DPS' || x.nome === 'pedRegEvento');
    const assinada = embutido && atributo(embutido, 'versao');
    if (!/^\d\.\d{2}$/.test(versao) || (assinada !== undefined && assinada !== versao)) falha(`versao da raiz (${versao.slice(0, 10)}) diferente da do documento assinado`);
  }

  if (atributo(sig, 'xmlns') !== DSIG_NS || sig.atributos.length !== 1) falha('<Signature> fora do namespace do XMLDSig ou com atributos extras');
  const [signedInfo, valor, keyInfo] = sequencia(sig, ['SignedInfo', 'SignatureValue', 'KeyInfo']) as [Elemento, Elemento, Elemento];
  if (signedInfo.atributos.length || valor.atributos.length || keyInfo.atributos.length) falha('atributos inesperados na <Signature>');
  const [c14n, metodo, ref] = sequencia(signedInfo, ['CanonicalizationMethod', 'SignatureMethod', 'Reference']) as [Elemento, Elemento, Elemento];
  const exclusivaSignedInfo = algoritmo(c14n, C14N);
  algoritmo(metodo, RSA_SHA256);
  if (ref.atributos.length !== 1 || atributo(ref, 'URI') !== `#${id}`) falha(`a Reference não aponta só para #${id}`);
  const [transforms, digestMethod, digestValue] = sequencia(ref, ['Transforms', 'DigestMethod', 'DigestValue']) as [Elemento, Elemento, Elemento];
  const [enveloped, c14nRef] = sequencia(transforms, ['Transform', 'Transform']) as [Elemento, Elemento];
  algoritmo(enveloped, ENVELOPED);
  const exclusivaRef = algoritmo(c14nRef, C14N);
  algoritmo(digestMethod, SHA256);

  // A Signature é irmã do elemento referenciado: a transformação enveloped não tira nada dele.
  if (!hash('sha256', canonicalizar(el, exclusivaRef), 'buffer').equals(base64(digestValue))) falha(`o digest de <${inf}> não confere: o conteúdo foi alterado`);

  const [x509Data] = sequencia(keyInfo, ['X509Data']) as [Elemento];
  const certs = filhosEstritos(x509Data);
  if (!certs.length || certs.some((c) => c.nome !== 'X509Certificate')) falha('<X509Data> sem certificado');
  let todos: X509Certificate[];
  try {
    todos = certs.map((c) => new X509Certificate(base64(c)));
  } catch (e) {
    return falha(e instanceof AssinaturaInvalida ? e.message : 'certificado ilegível na <KeyInfo>');
  }
  const [folha, ...extras] = todos as [X509Certificate, ...X509Certificate[]];
  const chave = folha.publicKey;
  if (chave.asymmetricKeyType !== 'rsa' || (chave.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) falha('a chave do certificado não é RSA de 2048 bits ou mais');
  if (!verify('sha256', Buffer.from(canonicalizar(signedInfo, exclusivaSignedInfo), 'utf8'), chave, base64(valor))) falha('o valor da assinatura não confere com o certificado');

  const caminho = cadeia(folha, extras, confianca);
  const em = dataDe(el, agora, op.naDataDoProcessamento ?? false);
  const vencido = caminho.find((c) => !vale(c, em));
  if (vencido) falha(`certificado fora da validade em ${em.toISOString()}: ${/CN=([^\n]+)/.exec(vencido.subject)?.[1] ?? vencido.subject}`);
  if (!confianca.titular(folha)) falha(`titular do certificado não aceito: ${/CN=([^\n]+)/.exec(folha.subject)?.[1] ?? folha.subject}`);
  return { certificado: folha, cadeia: caminho, data: em, elemento: el };
}

/** Titular padrão: certificado ICP-Brasil com CN num nome do domínio nfse.gov.br (o da SEFIN e do ADN). */
export function titularNfseGovBr(c: X509Certificate): boolean {
  const linhas = c.subject.split('\n');
  const cn = linhas.filter((l) => l.startsWith('CN='));
  return (
    linhas.includes('O=ICP-Brasil') &&
    cn.length === 1 &&
    /^CN=(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+nfse\.gov\.br$/i.test(cn[0]!)
  );
}
