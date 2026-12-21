/**
 * Parser XML mínimo para ler os XSDs oficiais na geração de código.
 * Não é usado em runtime. Suporta elementos, atributos, texto, comentários,
 * instruções de processamento e as entidades predefinidas.
 */

export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    const v = ENTITIES[e];
    if (v === undefined) throw new Error(`entidade desconhecida ${m}`);
    return v;
  });
}

// sticky: casa exatamente em lastIndex, sem copiar o resto do documento.
const TAG = /<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;

export function parseXml(src: string): XmlNode {
  let pos = 0;
  const root: XmlNode = { name: '#document', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const top = () => stack[stack.length - 1]!;
  while (pos < src.length) {
    const lt = src.indexOf('<', pos);
    if (lt < 0) {
      top().text += decode(src.slice(pos));
      break;
    }
    if (lt > pos) top().text += decode(src.slice(pos, lt));
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt);
      if (end < 0) throw new Error('comentário sem fim');
      pos = end + 3;
    } else if (src.startsWith('<?', lt)) {
      pos = src.indexOf('?>', lt) + 2;
    } else if (src.startsWith('<![CDATA[', lt)) {
      const end = src.indexOf(']]>', lt);
      top().text += src.slice(lt + 9, end);
      pos = end + 3;
    } else if (src.startsWith('<!', lt)) {
      throw new Error('DTD não suportada');
    } else if (src[lt + 1] === '/') {
      const end = src.indexOf('>', lt);
      const name = src.slice(lt + 2, end).trim();
      const node = stack.pop();
      if (!node || node.name !== name) throw new Error(`fechamento inesperado </${name}>`);
      pos = end + 1;
    } else {
      TAG.lastIndex = lt;
      const m = TAG.exec(src);
      if (!m) throw new Error(`tag inválida perto de ${src.slice(lt, lt + 60)}`);
      const attrs: Record<string, string> = {};
      for (const a of m[2]!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]!] = decode(a[2] ?? a[3] ?? '');
      const node: XmlNode = { name: m[1]!, attrs, children: [], text: '' };
      top().children.push(node);
      if (!m[3]) stack.push(node);
      pos = lt + m[0].length;
    }
  }
  if (stack.length !== 1) throw new Error(`elemento sem fechamento: <${top().name}>`);
  const el = root.children[0];
  if (!el) throw new Error('documento vazio');
  return el;
}
