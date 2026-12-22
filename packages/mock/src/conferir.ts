/**
 * Conferência da assinatura da DPS e do pedido de registro de evento, como a
 * SEFIN faz: sem assinatura, E0717; assinatura que não confere, E0714.
 *
 * Implementação própria, independente da do SDK (o mock não o importa, para
 * que um erro de um não esconda o do outro): leitor de XML e C14N 1.0,
 * inclusiva e exclusiva, com e sem comentários. Aceita o que um cliente
 * qualquer pode mandar (declaração XML, tags autofechadas, atributos fora de
 * ordem, CDATA, referências de caractere), RSA-SHA1 e RSA-SHA256. Prefixo de
 * namespace em uso é E1228, como na SEFIN.
 * Não confere a cadeia nem o titular do certificado (E0715, E0716 e E0718):
 * os certificados de teste não são ICP-Brasil.
 */
import { createHash, verify, X509Certificate } from 'node:crypto';

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const NFSE = 'http://www.sped.fazenda.gov.br/nfse';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
const C14N: Record<string, { exclusiva: boolean; comentarios: boolean }> = {
  'http://www.w3.org/TR/2001/REC-xml-c14n-20010315': { exclusiva: false, comentarios: false },
  'http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments': { exclusiva: false, comentarios: true },
  'http://www.w3.org/2001/10/xml-exc-c14n#': { exclusiva: true, comentarios: false },
  'http://www.w3.org/2001/10/xml-exc-c14n#WithComments': { exclusiva: true, comentarios: true },
};
const TIPOS_EVENTO = new Set(['101101', '101103', '105102', '105104', '105105', '202201', '202205', '203202', '203206', '204203', '204207', '205204', '205208', '305101', '305102', '305103']);
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature';
const ASSINATURA: Record<string, string> = {
  'http://www.w3.org/2000/09/xmldsig#rsa-sha1': 'sha1',
  'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256': 'sha256',
};
const DIGEST: Record<string, string> = {
  'http://www.w3.org/2000/09/xmldsig#sha1': 'sha1',
  'http://www.w3.org/2001/04/xmlenc#sha256': 'sha256',
};

// ---- leitor de XML ----

interface Atributo {
  nome: string;
  prefixo: string;
  local: string;
  uri: string;
  valor: string;
}
interface Elemento {
  tipo: 'el';
  nome: string;
  prefixo: string;
  local: string;
  uri: string;
  atributos: Atributo[];
  /** Namespaces em escopo (prefixo, '' para o padrão → URI, '' para nenhum); compartilhado com o pai quando o elemento não declara nenhum. */
  escopo: ReadonlyMap<string, string>;
  filhos: No[];
  pai: Elemento | undefined;
}
type No = Elemento | { tipo: 'texto'; valor: string } | { tipo: 'comentario'; valor: string } | { tipo: 'pi'; alvo: string; dados: string };

class XmlInvalido extends Error {}
const invalido = (m: string): never => {
  throw new XmlInvalido(m);
};

/** Produção Char do XML 1.0. */
const charXml = (cp: number) => cp === 0x9 || cp === 0xa || cp === 0xd || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff);
const PROIBIDO = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
/** Limites contra entrada patológica (o corpo já é limitado a 10 MB). */
const MAX_ATRIBUTOS = 256;
const MAX_NOS = 200_000;
const MAX_NS_ESCOPO = 64;
const MAX_DECLARACOES = 1000;
const ESCOPO_INICIAL: ReadonlyMap<string, string> = new Map([['xml', XML_NS]]);

const ENTIDADES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
function decodificar(s: string): string {
  return s.replace(/&([^;& \t\n\r]*);?/g, (todo, nome: string) => {
    if (!todo.endsWith(';')) return invalido('& sem ;');
    if (nome in ENTIDADES) return ENTIDADES[nome]!;
    const m = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(nome);
    if (!m) return invalido(`entidade desconhecida &${nome};`);
    const cp = m[1] !== undefined ? parseInt(m[1], 16) : Number(m[2]);
    if (!charXml(cp)) return invalido('referência a caractere proibido no XML 1.0');
    return String.fromCodePoint(cp);
  });
}

// NameStartChar e NameChar do XML 1.0 (5ª edição), sem ":" (NCName); o nome é NCName ou prefixo:NCName.
const INICIO = 'A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NCNAME = `[${INICIO}][${INICIO}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*`;
const NOME = new RegExp(`^${NCNAME}(?::${NCNAME})?$`, 'u');
const NCNAME_SO = new RegExp(`^${NCNAME}$`, 'u');
// Espaço no XML é só espaço, tab, CR e LF (o \s do JS pega outros); o CR já foi normalizado.
const ESPACO = /[ \t\n]*/y;
const NOME_TAG = /[^ \t\n/>]+/y;
const ATRIBUTO = /([^ \t\n=/>]+)[ \t\n]*=[ \t\n]*(["'])/y;
// XMLDecl do XML 1.0: version, encoding e standalone, nessa ordem.
const DECLARACAO = /^<\?xml[ \t\n]+version[ \t\n]*=[ \t\n]*(["'])1\.[0-9]+\1(?:[ \t\n]+encoding[ \t\n]*=[ \t\n]*["']([A-Za-z][A-Za-z0-9._-]*)["'])?(?:[ \t\n]+standalone[ \t\n]*=[ \t\n]*(["'])(?:yes|no)\3)?[ \t\n]*\?>/;
const PI = new RegExp(`^(${NCNAME}(?::${NCNAME})?)(?:[ \\t\\n]+([\\s\\S]*))?$`, 'u');
function partes(nome: string): [string, string] {
  if (!NOME.test(nome)) invalido(`nome inválido: ${nome}`);
  const i = nome.indexOf(':');
  return i < 0 ? ['', nome] : [nome.slice(0, i), nome.slice(i + 1)];
}

function ler(xml: string, op: { semComentarios?: boolean } = {}): Elemento {
  const s = xml.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (PROIBIDO.test(s)) invalido('caractere proibido no XML 1.0');
  let p = 0;
  let nos = 0;
  let declaradas = 0;
  let raiz: Elemento | undefined;
  let atual: Elemento | undefined;
  const pilha: Elemento[] = [];
  if (/^<\?xml[ \t\n?]/.test(s)) {
    const decl = DECLARACAO.exec(s);
    if (!decl) invalido('declaração XML mal formada');
    if (decl![2] && !/^utf-8$/i.test(decl![2])) invalido(`codificação ${decl![2]}: só UTF-8`);
    p = decl![0].length;
  }
  while (p < s.length) {
    if (++nos > MAX_NOS) invalido('nós demais');
    const lt = s.indexOf('<', p);
    const texto = s.slice(p, lt < 0 ? s.length : lt);
    if (texto) {
      if (texto.includes(']]>')) invalido(']]> fora de CDATA');
      if (atual) atual.filhos.push({ tipo: 'texto', valor: decodificar(texto) });
      else if (/[^ \t\n]/.test(texto)) invalido('texto fora do elemento raiz');
    }
    if (lt < 0) break;
    p = lt;
    if (s.startsWith('<!--', p)) {
      const fim = s.indexOf('-->', p + 4);
      if (fim < 0) invalido('comentário sem fim');
      const valor = s.slice(p + 4, fim);
      if (valor.includes('--') || valor.endsWith('-')) invalido('-- dentro de comentário');
      if (op.semComentarios) invalido('comentário não aceito');
      if (atual) atual.filhos.push({ tipo: 'comentario', valor });
      p = fim + 3;
    } else if (s.startsWith('<![CDATA[', p)) {
      if (!atual) invalido('CDATA fora do elemento raiz');
      const fim = s.indexOf(']]>', p + 9);
      if (fim < 0) invalido('CDATA sem fim');
      atual!.filhos.push({ tipo: 'texto', valor: s.slice(p + 9, fim) });
      p = fim + 3;
    } else if (s.startsWith('<!', p)) {
      invalido('DOCTYPE e declarações não são aceitos');
    } else if (s.startsWith('<?', p)) {
      const fim = s.indexOf('?>', p + 2);
      if (fim < 0) invalido('instrução de processamento sem fim');
      const m = PI.exec(s.slice(p + 2, fim));
      if (!m || m[1]!.toLowerCase() === 'xml') invalido('instrução de processamento inválida');
      if (op.semComentarios) invalido('instrução de processamento não aceita');
      if (atual) atual.filhos.push({ tipo: 'pi', alvo: m![1]!, dados: m![2] ?? '' });
      p = fim + 2;
    } else if (s.startsWith('</', p)) {
      const fim = s.indexOf('>', p);
      if (fim < 0) invalido('tag de fechamento sem fim');
      // O nome vem logo depois de "</"; espaço, só antes do ">".
      const nome = /^([^ \t\n>]+)[ \t\n]*$/.exec(s.slice(p + 2, fim))?.[1] ?? invalido('tag de fechamento mal formada');
      if (!atual || nome !== atual.nome) invalido(`fechamento inesperado </${nome}>`);
      pilha.pop();
      atual = pilha.at(-1);
      p = fim + 1;
    } else {
      if (raiz && !atual) invalido('mais de um elemento raiz');
      p = abrir(s, p + 1);
    }
  }
  if (!raiz || pilha.length) return invalido('documento incompleto');
  return raiz;

  function abrir(s: string, inicio: number): number {
    NOME_TAG.lastIndex = inicio;
    const m = NOME_TAG.exec(s);
    if (!m) return invalido('tag sem nome');
    const nome = m[0];
    let q = inicio + nome.length;
    const brutos: [string, string][] = [];
    const vistos = new Set<string>();
    for (;;) {
      ESPACO.lastIndex = q;
      const espaco = ESPACO.exec(s)![0].length;
      q += espaco;
      if (s.startsWith('/>', q) || s[q] === '>') break;
      if (!espaco) invalido(`atributo sem espaço antes em <${nome}>`);
      ATRIBUTO.lastIndex = q;
      const a = ATRIBUTO.exec(s);
      if (!a) return invalido(`atributo mal formado em <${nome}>`);
      const fim = s.indexOf(a[2]!, q + a[0].length);
      if (fim < 0) invalido('valor de atributo sem fim');
      const bruto = s.slice(q + a[0].length, fim);
      if (bruto.includes('<')) invalido('< em valor de atributo');
      if (vistos.has(a[1]!)) invalido(`atributo repetido: ${a[1]}`);
      if (vistos.add(a[1]!).size > MAX_ATRIBUTOS) invalido('atributos demais num elemento');
      // Normalização de valor de atributo (XML 1.0, 3.3.3): espaço literal vira espaço; referências ficam.
      brutos.push([a[1]!, decodificar(bruto.replace(/[\t\n]/g, ' '))]);
      q = fim + 1;
    }
    const vazio = s.startsWith('/>', q);
    // Sem declarações próprias, o elemento usa o mapa do pai (não copia).
    const declaracoes = brutos.filter(([n]) => n === 'xmlns' || n.startsWith('xmlns:'));
    let escopo = atual?.escopo ?? ESCOPO_INICIAL;
    if (declaracoes.length) {
      if ((declaradas += declaracoes.length) > MAX_DECLARACOES) invalido('declarações de namespace demais');
      const novo = new Map(escopo);
      for (const [n, v] of declaracoes) {
        // Namespaces em XML 1.0: xml só com o seu namespace, xmlns nunca, e nenhum outro com esses dois.
        const p = n === 'xmlns' ? '' : n.slice(6);
        if (n !== 'xmlns' && !NCNAME_SO.test(p)) invalido(`prefixo inválido em ${n}`);
        if (p === 'xmlns') invalido('o prefixo xmlns não pode ser declarado');
        if (p === 'xml' ? v !== XML_NS : v === XML_NS || v === XMLNS_NS) invalido(`vinculação reservada inválida: ${n}="${v}"`);
        if (p && !v) invalido('prefixo declarado com URI vazia');
        novo.set(p, v);
      }
      if (novo.size > MAX_NS_ESCOPO) invalido('namespaces demais em escopo');
      escopo = novo;
    }
    const [prefixo, local] = partes(nome);
    const uri = escopo.get(prefixo) ?? (prefixo ? invalido(`prefixo não declarado: ${prefixo}`) : '');
    const atributos: Atributo[] = [];
    const expandidos = new Set<string>();
    for (const [n, v] of brutos) {
      if (n === 'xmlns' || n.startsWith('xmlns:')) continue;
      const [ap, al] = partes(n);
      const auri = ap ? (escopo.get(ap) ?? invalido(`prefixo não declarado: ${ap}`)) : '';
      if (expandidos.has(`${auri}\n${al}`)) invalido(`atributo repetido: ${n}`);
      expandidos.add(`${auri}\n${al}`);
      atributos.push({ nome: n, prefixo: ap, local: al, uri: auri, valor: v });
    }
    const el: Elemento = { tipo: 'el', nome, prefixo, local, uri, atributos, escopo, filhos: [], pai: atual };
    if (atual) atual.filhos.push(el);
    else raiz = el;
    if (!vazio) {
      if (pilha.length >= 100) invalido('aninhamento profundo demais');
      pilha.push(el);
      atual = el;
    }
    return q + (vazio ? 2 : 1);
  }
}

// ---- C14N 1.0 (inclusiva e exclusiva) de uma subárvore ----

const escTexto = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
const escAtributo = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;').replace(/\r/g, '&#xD;');
// Ordem por ponto de código (a dos bytes UTF-8, como no libxml2), não a do UTF-16 do JS.
const compara = (a: string, b: string) => (a === b ? 0 : Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));

interface Modo {
  exclusiva: boolean;
  comentarios: boolean;
  /** InclusiveNamespaces PrefixList da exclusiva ('#default' é o padrão). */
  inclusivos: Set<string>;
}

function canonicalizar(apice: Elemento, modo: Modo, excluir?: Elemento): string {
  let out = '';
  const visitar = (el: Elemento, renderizados: Map<string, string>) => {
    let candidatos: string[];
    if (modo.exclusiva) {
      const usados = new Set([el.prefixo, ...el.atributos.filter((a) => a.prefixo).map((a) => a.prefixo)]);
      for (const p of modo.inclusivos) if (el.escopo.has(p === '#default' ? '' : p)) usados.add(p === '#default' ? '' : p);
      candidatos = [...usados];
    } else candidatos = [...el.escopo.keys(), ''];
    const proprios = new Map(renderizados);
    const ns: [string, string][] = [];
    for (const p of new Set(candidatos)) {
      if (p === 'xml') continue;
      const uri = el.escopo.get(p) ?? '';
      if (p === '' && uri === '') {
        // xmlns="" só desfaz um padrão não vazio já renderizado acima.
        if (renderizados.get('')) {
          ns.push(['', '']);
          proprios.set('', '');
        }
        continue;
      }
      if (renderizados.get(p) !== uri) {
        ns.push([p, uri]);
        proprios.set(p, uri);
      }
    }
    ns.sort((a, b) => compara(a[0], b[0]));
    let atributos = el.atributos;
    if (!modo.exclusiva && el === apice) {
      // Inclusiva: o ápice herda os xml:* dos ancestrais que ele não tem.
      const herdados: Atributo[] = [];
      for (let a = el.pai; a; a = a.pai)
        for (const x of a.atributos) if (x.uri === XML_NS && !atributos.some((y) => y.uri === XML_NS && y.local === x.local) && !herdados.some((y) => y.local === x.local)) herdados.push(x);
      atributos = [...atributos, ...herdados];
    }
    const ordenados = [...atributos].sort((a, b) => compara(a.uri, b.uri) || compara(a.local, b.local));
    out += `<${el.nome}`;
    for (const [p, uri] of ns) out += `${p ? ` xmlns:${p}` : ' xmlns'}="${escAtributo(uri)}"`;
    for (const a of ordenados) out += ` ${a.nome}="${escAtributo(a.valor)}"`;
    out += '>';
    for (const f of el.filhos) {
      if (f.tipo === 'el') {
        if (f !== excluir) visitar(f, proprios);
      } else if (f.tipo === 'texto') out += escTexto(f.valor);
      else if (f.tipo === 'comentario') {
        if (modo.comentarios) out += `<!--${f.valor}-->`;
      } else out += `<?${f.alvo}${f.dados ? ' ' + f.dados : ''}?>`;
    }
    out += `</${el.nome}>`;
  };
  visitar(apice, new Map());
  return out;
}

// ---- assinatura ----

const elementos = (el: Elemento) => el.filhos.filter((f): f is Elemento => f.tipo === 'el');
const dsig = (el: Elemento, local: string) => elementos(el).filter((f) => f.uri === DSIG && f.local === local);
const texto = (el: Elemento) =>
  el.filhos
    .filter((f) => f.tipo === 'texto')
    .map((f) => (f as { valor: string }).valor)
    .join('');
const attr = (el: Elemento | undefined, nome: string) => el?.atributos.find((a) => a.uri === '' && a.local === nome)?.valor;
const base64 = (s: string) => {
  const limpo = s.replace(/[ \t\n\r]+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(limpo)) invalido('base64 inválido');
  return Buffer.from(limpo, 'base64');
};

function modo(metodo: Elemento): Modo {
  const alg = attr(metodo, 'Algorithm') ?? '';
  const c = C14N[alg];
  if (!c) return invalido(`canonicalização não suportada: ${alg}`);
  const inclusivos = new Set<string>();
  for (const f of elementos(metodo)) {
    if (f.local !== 'InclusiveNamespaces' || f.uri !== 'http://www.w3.org/2001/10/xml-exc-c14n#' || !c.exclusiva) invalido(`elemento inesperado em ${metodo.local}: ${f.local}`);
    for (const p of (attr(f, 'PrefixList') ?? '').split(/[ \t\n\r]+/)) if (p) inclusivos.add(p);
  }
  return { ...c, inclusivos };
}

const um = (lista: Elemento[], oque: string): Elemento => (lista.length === 1 ? lista[0]! : invalido(`${oque}: esperado um, veio ${lista.length}`));

function conferirAssinatura(inf: Elemento, sig: Elemento): void {
  const si = um(dsig(sig, 'SignedInfo'), 'SignedInfo');
  const canon = modo(um(dsig(si, 'CanonicalizationMethod'), 'CanonicalizationMethod'));
  const algAssinatura = ASSINATURA[attr(um(dsig(si, 'SignatureMethod'), 'SignatureMethod'), 'Algorithm') ?? ''] ?? invalido('SignatureMethod não suportado (use RSA-SHA1 ou RSA-SHA256)');
  const ref = um(dsig(si, 'Reference'), 'Reference');
  const id = attr(inf, 'Id');
  if (!id || attr(ref, 'URI') !== `#${id}`) invalido(`a Reference não aponta para o Id de ${inf.local}`);
  let transformacao: Modo = { exclusiva: false, comentarios: false, inclusivos: new Set() };
  let excluir: Elemento | undefined;
  const transformacoes = dsig(ref, 'Transforms');
  if (transformacoes.length > 1) invalido('mais de um Transforms');
  const lista = transformacoes[0] ? dsig(transformacoes[0], 'Transform') : [];
  lista.forEach((t, i) => {
    const alg = attr(t, 'Algorithm') ?? '';
    if (alg === ENVELOPED) excluir = sig;
    else if (C14N[alg] && i === lista.length - 1) transformacao = modo(t);
    else invalido(`transformação não suportada: ${alg}`);
  });
  // Referência por "#Id" (XPointer bare name): sem comentários, mesmo com WithComments.
  transformacao = { ...transformacao, comentarios: false };
  const algDigest = DIGEST[attr(um(dsig(ref, 'DigestMethod'), 'DigestMethod'), 'Algorithm') ?? ''] ?? invalido('DigestMethod não suportado (use SHA-1 ou SHA-256)');
  const esperado = base64(texto(um(dsig(ref, 'DigestValue'), 'DigestValue')));
  const digest = createHash(algDigest).update(canonicalizar(inf, transformacao, excluir), 'utf8').digest();
  if (!digest.equals(esperado)) invalido(`o DigestValue não confere com ${inf.local}`);

  const x509 = dsig(sig, 'KeyInfo').flatMap((k) => dsig(k, 'X509Data')).flatMap((d) => dsig(d, 'X509Certificate'));
  if (!x509.length) invalido('KeyInfo sem X509Certificate');
  let cert: X509Certificate;
  try {
    cert = new X509Certificate(base64(texto(x509[0]!)));
  } catch {
    return invalido('X509Certificate ilegível');
  }
  if (cert.publicKey.asymmetricKeyType !== 'rsa') invalido('a chave do certificado não é RSA');
  const valor = base64(texto(um(dsig(sig, 'SignatureValue'), 'SignatureValue')));
  let confere = false;
  try {
    confere = verify(algAssinatura, Buffer.from(canonicalizar(si, canon), 'utf8'), cert.publicKey, valor);
  } catch {
    // Chave incompatível com o algoritmo ou assinatura malformada: é assinatura inválida, não erro do mock.
  }
  if (!confere) invalido('o SignatureValue não confere com o certificado');
}

export interface ErroAssinatura {
  Codigo: 'E0714' | 'E0717' | 'E1228' | 'E1235';
  Descricao: string;
  Complemento?: string;
}

/** O que foi conferido, lido do próprio elemento assinado (não de uma busca no texto). */
export interface Conferido {
  /** O Id do inf*. */
  id: string;
  /** No pedido de evento, o tipo (o filho e101101, e105102... do infPedReg), sem o "e". */
  tipoEvento?: string;
  /**
   * O documento conferido em forma canônica (C14N inclusiva, sem comentários):
   * o que o servidor processa e embute, para que nenhuma busca no texto ache
   * tags dentro de CDATA ou fora do que foi lido.
   */
  texto: string;
}

/**
 * Confere `<raiz><inf Id=...>...</inf><Signature/></raiz>` (raiz DPS ou
 * pedRegEvento, no namespace da NFS-e). Devolve o erro, como a SEFIN, ou o
 * que foi conferido.
 */
export function conferir(xml: string, raiz: 'DPS' | 'pedRegEvento', inf: 'infDPS' | 'infPedReg'): ErroAssinatura | Conferido {
  const doc = raiz === 'DPS' ? 'da DPS' : 'do Pedido de Registro de Evento';
  let r: Elemento;
  try {
    // Sem comentários nem instruções de processamento: ficam fora da digest, e o
    // servidor lê campos do texto; assim, tudo o que ele lê está assinado.
    r = ler(xml, { semComentarios: true });
  } catch (e) {
    return { Codigo: 'E1235', Descricao: 'Falha no schema XML', Complemento: e instanceof XmlInvalido ? e.message : 'XML ilegível' };
  }
  if (r.local !== raiz || r.uri !== NFSE) return { Codigo: 'E1235', Descricao: 'Falha no schema XML', Complemento: `raiz ${r.nome}, esperada ${raiz}` };
  // Como a SEFIN: nenhum prefixo de namespace em uso (nem ds:Signature); xml:* é do próprio XML.
  for (const pilha = [r]; pilha.length; ) {
    const el = pilha.pop()!;
    if (el.prefixo || el.atributos.some((a) => a.prefixo && a.prefixo !== 'xml'))
      return { Codigo: 'E1228', Descricao: 'Uso de prefixo de namespace não permitido na área de dados descompactada.', Complemento: el.nome };
    pilha.push(...elementos(el));
  }
  const sigs = dsig(r, 'Signature');
  if (!sigs.length) return { Codigo: 'E0717', Descricao: `A assinatura é obrigatória quando for enviado para o Web Service. É obrigatória a existência da assinatura ${doc} quando for enviado para Web Service.` };
  try {
    // Estrutura do XSD: a raiz tem só o inf* e a Signature, nessa ordem (nada fora do que foi assinado).
    const filhos = elementos(r);
    if (filhos.length !== 2 || filhos[0]!.local !== inf || filhos[0]!.uri !== NFSE || filhos[1] !== sigs[0])
      invalido(`a raiz ${raiz} deve ter só ${inf} seguido de Signature`);
    if (r.filhos.some((f) => f.tipo === 'texto' && /[^ \t\n]/.test(f.valor))) invalido(`texto solto na raiz ${raiz}`);
    const el = filhos[0]!;
    conferirAssinatura(el, um(sigs, 'Signature'));
    const texto = canonicalizar(r, { exclusiva: false, comentarios: false, inclusivos: new Set() });
    if (raiz === 'DPS') return { id: attr(el, 'Id')!, texto };
    // Exatamente um evento, da lista fechada do XSD (spec/xsd, iguais na 1.01 e na 1.02).
    const eventos = elementos(el).filter((f) => /^e\d{6}$/.test(f.local));
    const tipo = eventos.length === 1 && eventos[0]!.uri === NFSE && TIPOS_EVENTO.has(eventos[0]!.local.slice(1)) ? eventos[0]!.local.slice(1) : undefined;
    if (!tipo) return { Codigo: 'E1235', Descricao: 'Falha no schema XML', Complemento: `o infPedReg deve ter um evento do leiaute (${eventos.map((e) => e.local).join(', ') || 'nenhum'})` };
    return { id: attr(el, 'Id')!, tipoEvento: tipo, texto };
  } catch (e) {
    if (!(e instanceof XmlInvalido)) throw e;
    return { Codigo: 'E0714', Descricao: 'Arquivo enviado com erro na assinatura.', Complemento: e.message };
  }
}

/** Só para os testes: a forma canônica de um elemento (pelo nome local), para comparar com o xmllint. */
export function canonicaDe(xml: string, local: string, opcoes: { exclusiva?: boolean; comentarios?: boolean } = {}): string {
  const procurar = (el: Elemento): Elemento | undefined => (el.local === local ? el : elementos(el).map(procurar).find(Boolean));
  const el = procurar(ler(xml));
  if (!el) throw new Error(`elemento ${local} ausente`);
  return canonicalizar(el, { exclusiva: !!opcoes.exclusiva, comentarios: !!opcoes.comentarios, inclusivos: new Set() });
}
