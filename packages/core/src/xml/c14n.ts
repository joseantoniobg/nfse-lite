/**
 * Leitor de XML mínimo e C14N 1.0 (inclusiva, RFC 3076, ou exclusiva, sem
 * lista de prefixos inclusivos) de um elemento, para
 * conferir a assinatura de documentos recebidos. Na escrita não precisamos
 * disso (o writer já emite a forma canônica), mas a SEFIN reserializa o que
 * assina: tags autofechadas, atributos fora de ordem, namespace redeclarado.
 *
 * Aceita só o que os documentos da SEFIN e do ADN usam, e recusa o resto em
 * vez de interpretar pela metade: sem DOCTYPE, comentário, CDATA nem
 * instrução de processamento (além da declaração XML); entidades só as cinco
 * predefinidas e referências numéricas; nomes ASCII. Sem comentários, a C14N
 * "com comentários" (a que a SEFIN declara) e a "sem" dão o mesmo resultado.
 */

export interface Elemento {
  /** Nome qualificado, como está no XML (com prefixo, se houver). */
  nome: string;
  /** Atributos na ordem do XML, com os valores já decodificados; inclui as declarações xmlns. */
  atributos: [string, string][];
  /** Filhos: elementos e trechos de texto (já decodificados). */
  filhos: (Elemento | string)[];
  pai: Elemento | undefined;
}

// Tetos contra XML feito para esgotar memória (um gzip pequeno pode trazer milhões de tags).
// Uma NFS-e tem ~10 KB e ~150 elementos; os limites ficam muito acima disso.
const PROFUNDIDADE_MAXIMA = 64;
const TAMANHO_MAXIMO = 2 * 1024 * 1024;
const ELEMENTOS_MAXIMOS = 20_000;
const ATRIBUTOS_POR_ELEMENTO = 64;
const NOME = /[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?/y;
const ESPACO = /[ \t\n]*/y;
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const ENTIDADES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodificar(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&([^;&]*);?/g, (todo, ref: string) => {
    if (!todo.endsWith(';')) throw new Error('XML com "&" fora de uma referência');
    const nomeada = ENTIDADES[ref];
    if (nomeada !== undefined) return nomeada;
    const m = /^#(?:x([0-9A-Fa-f]{1,6})|([0-9]{1,7}))$/.exec(ref);
    const cp = m ? parseInt(m[1] ?? m[2]!, m[1] ? 16 : 10) : NaN;
    const valido = cp === 0x9 || cp === 0xa || cp === 0xd || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff);
    if (!valido) throw new Error(`referência inválida no XML: ${todo.slice(0, 20)}`);
    return String.fromCodePoint(cp);
  });
}

/** Lê o documento inteiro. Lança Error em qualquer coisa fora do subconjunto aceito. */
export function lerXml(entrada: string): Elemento {
  if (entrada.length > TAMANHO_MAXIMO) throw new Error(`XML acima de ${TAMANHO_MAXIMO / 1024 / 1024} MB`);
  // Fim de linha normalizado antes de tudo, como manda o XML 1.0 (2.11).
  const xml = entrada.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let i = 0;
  const decl = /^[ \t\n]*<\?xml[ \t\n][^?]*\?>/.exec(xml);
  if (decl) i = decl[0].length;
  let raiz: Elemento | undefined;
  let atual: Elemento | undefined;
  let profundidade = 0;
  let contados = 0;

  const nome = (): string => {
    NOME.lastIndex = i;
    const m = NOME.exec(xml);
    if (!m) throw new Error(`nome inválido no XML (posição ${i})`);
    i = NOME.lastIndex;
    return m[0];
  };
  const espaco = (): boolean => {
    ESPACO.lastIndex = i;
    ESPACO.exec(xml);
    const andou = ESPACO.lastIndex > i;
    i = ESPACO.lastIndex;
    return andou;
  };

  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    const texto = xml.slice(i, lt < 0 ? xml.length : lt);
    if (texto) {
      if (!atual) {
        if (!/^[ \t\n]*$/.test(texto)) throw new Error('texto fora do elemento raiz');
      } else {
        const t = decodificar(texto);
        const ultimo = atual.filhos.at(-1);
        if (typeof ultimo === 'string') atual.filhos[atual.filhos.length - 1] = ultimo + t;
        else atual.filhos.push(t);
      }
    }
    if (lt < 0) break;
    i = lt + 1;
    const c = xml[i];
    if (c === '!' || c === '?') throw new Error('XML com comentário, CDATA, DOCTYPE ou instrução de processamento');
    if (c === '/') {
      i++;
      const n = nome();
      espaco();
      if (xml[i] !== '>' || !atual || atual.nome !== n) throw new Error(`fechamento </${n}> inesperado`);
      i++;
      atual = atual.pai;
      profundidade--;
      continue;
    }
    if (raiz && !atual) throw new Error('mais de um elemento raiz');
    if (++contados > ELEMENTOS_MAXIMOS) throw new Error(`XML com mais de ${ELEMENTOS_MAXIMOS} elementos`);
    const el: Elemento = { nome: nome(), atributos: [], filhos: [], pai: atual };
    for (;;) {
      const separado = espaco();
      if (xml[i] === '>' || xml.startsWith('/>', i)) break;
      if (!separado) throw new Error(`atributo sem espaço antes, em <${el.nome}>`);
      const a = nome();
      espaco();
      if (xml[i] !== '=') throw new Error(`atributo ${a} sem valor`);
      i++;
      espaco();
      const aspa = xml[i];
      if (aspa !== '"' && aspa !== "'") throw new Error(`valor do atributo ${a} sem aspas`);
      const fim = xml.indexOf(aspa, i + 1);
      if (fim < 0) throw new Error(`valor do atributo ${a} sem fim`);
      const bruto = xml.slice(i + 1, fim);
      if (bruto.includes('<')) throw new Error(`"<" no valor do atributo ${a}`);
      if (el.atributos.some(([k]) => k === a)) throw new Error(`atributo ${a} repetido`);
      if (el.atributos.length >= ATRIBUTOS_POR_ELEMENTO) throw new Error(`<${el.nome}> com atributos demais`);
      // Normalização de valor de atributo (3.3.3), sem DTD: TAB e LF literais viram espaço.
      el.atributos.push([a, decodificar(bruto.replace(/[\t\n]/g, ' '))]);
      i = fim + 1;
    }
    if (atual) {
      atual.filhos.push(el);
    } else raiz = el;
    if (xml[i] === '/') {
      i += 2;
    } else {
      i++;
      if (++profundidade > PROFUNDIDADE_MAXIMA) throw new Error('XML aninhado demais');
      atual = el;
    }
  }
  if (!raiz || atual) throw new Error('XML incompleto');
  return raiz;
}

export const elementos = (e: Elemento): Elemento[] => e.filhos.filter((f): f is Elemento => typeof f !== 'string');
export const atributo = (e: Elemento, nome: string): string | undefined => e.atributos.find(([k]) => k === nome)?.[1];
/** O texto do elemento, se ele só tiver texto. */
export const textoDe = (e: Elemento): string | undefined => (e.filhos.every((f) => typeof f === 'string') ? e.filhos.join('') : undefined);

/** Namespaces em escopo no elemento: prefixo ('' = padrão) → URI. */
function emEscopo(e: Elemento | undefined): Map<string, string> {
  const cadeia: Elemento[] = [];
  for (let x = e; x; x = x.pai) cadeia.unshift(x);
  const ns = new Map<string, string>();
  for (const x of cadeia)
    for (const [k, v] of x.atributos) {
      if (k === 'xmlns') ns.set('', v);
      else if (k.startsWith('xmlns:')) ns.set(k.slice(6), v);
    }
  return ns;
}

const escTexto = (s: string) => s.replace(/[&<>\r]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\r': '&#xD;' })[c]!);
const escAttr = (s: string) => s.replace(/[&<"\t\n\r]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;', '\t': '&#x9;', '\n': '&#xA;', '\r': '&#xD;' })[c]!);
const comparar = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * C14N do elemento como subconjunto do documento (o que a transformação de
 * uma Reference "#Id" produz). Na inclusiva, o elemento recebe todos os
 * namespaces em escopo e os atributos xml:* dos ancestrais; na exclusiva (a
 * que a SEFIN usa), cada elemento declara só os namespaces que usa no nome ou
 * nos atributos e que ainda não foram declarados acima dele na saída.
 */
export function canonicalizar(e: Elemento, exclusiva = false): string {
  // Atributos xml:* dos ancestrais (o mais próximo vale), herdados pelo ápice na inclusiva.
  const herdados = new Map<string, string>();
  if (!exclusiva) for (let x = e.pai; x; x = x.pai) for (const [k, v] of x.atributos) if (k.startsWith('xml:') && !herdados.has(k)) herdados.set(k, v);
  const partes: string[] = [];
  escrever(e, emEscopo(e.pai), new Map(), herdados, partes, true, exclusiva);
  return partes.join('');
}

function escrever(
  e: Elemento,
  nsPai: Map<string, string>,
  renderizados: Map<string, string>,
  herdados: Map<string, string>,
  saida: string[],
  apice: boolean,
  exclusiva: boolean,
): void {
  const ns = new Map(nsPai);
  for (const [k, v] of e.atributos) {
    if (k === 'xmlns') ns.set('', v);
    else if (k.startsWith('xmlns:')) {
      if (v === '') throw new Error(`declaração vazia de ${k} (XML 1.1) não é aceita`);
      ns.set(k.slice(6), v);
    }
  }
  const prefixoDe = (nome: string) => (nome.includes(':') ? nome.slice(0, nome.indexOf(':')) : '');
  const proprios = e.atributos.filter(([k]) => k !== 'xmlns' && !k.startsWith('xmlns:'));

  // Inclusiva: no ápice, todos os em escopo; abaixo, os que mudam em relação ao pai.
  // Exclusiva: os prefixos usados pelo elemento (o padrão, se ele não tem prefixo) e seus atributos.
  const candidatos = exclusiva
    ? new Set([prefixoDe(e.nome), ...proprios.map(([k]) => prefixoDe(k)).filter((p) => p !== '' && p !== 'xml')])
    : new Set(ns.keys());
  const declaracoes: [string, string][] = [];
  const meus = new Map(renderizados);
  for (const p of candidatos) {
    const uri = ns.get(p) ?? '';
    if (!exclusiva && !apice && nsPai.get(p) === uri) continue;
    if (exclusiva && renderizados.get(p) === uri) continue;
    // xmlns="" só quando desfaz um padrão declarado acima na saída.
    if (p === '' && uri === '' && !(renderizados.get('') ?? '')) continue;
    declaracoes.push([p, uri]);
    meus.set(p, uri);
  }
  declaracoes.sort((a, b) => comparar(a[0], b[0]));

  const uriDe = (prefixo: string): string => {
    if (prefixo === 'xml') return XML_NS;
    const u = ns.get(prefixo);
    if (u === undefined) throw new Error(`prefixo ${prefixo} sem declaração`);
    return u;
  };
  const prefixoEl = prefixoDe(e.nome);
  if (prefixoEl) uriDe(prefixoEl);

  const comuns: [string, string, string, string][] = []; // [uri, local, nome, valor]
  const vistos = new Set<string>();
  if (apice) for (const [k, v] of herdados) if (!proprios.some(([n]) => n === k)) proprios.push([k, v]);
  for (const [k, v] of proprios) {
    const dois = k.indexOf(':');
    const uri = dois < 0 ? '' : uriDe(k.slice(0, dois));
    const local = dois < 0 ? k : k.slice(dois + 1);
    if (vistos.has(`${uri} ${local}`)) throw new Error(`atributo ${k} repetido`);
    vistos.add(`${uri} ${local}`);
    comuns.push([uri, local, k, v]);
  }
  comuns.sort((a, b) => comparar(a[0], b[0]) || comparar(a[1], b[1]));

  let tag = `<${e.nome}`;
  for (const [p, uri] of declaracoes) tag += ` ${p ? `xmlns:${p}` : 'xmlns'}="${escAttr(uri)}"`;
  for (const [, , k, v] of comuns) tag += ` ${k}="${escAttr(v)}"`;
  saida.push(tag + '>');
  for (const f of e.filhos) {
    if (typeof f === 'string') saida.push(escTexto(f));
    else escrever(f, ns, meus, herdados, saida, false, exclusiva);
  }
  saida.push(`</${e.nome}>`);
}
