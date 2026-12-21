/**
 * Writer de XML que já emite a forma canônica (C14N 1.0, RFC 3076) do que
 * gera: sem declaração, sem elementos vazios abreviados, escapes de C14N.
 * Assim a canonicalização da nossa própria saída é a identidade, e assinar
 * não exige DOM nem xml-crypto.
 */

/** Escape de texto em C14N: só &, <, > e CR. Aspas ficam literais. */
export function escapeText(value: string): string {
  let out = '';
  let last = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    let rep: string | undefined;
    if (c === 38) rep = '&amp;';
    else if (c === 60) rep = '&lt;';
    else if (c === 62) rep = '&gt;';
    else if (c === 13) rep = '&#xD;';
    if (rep) {
      out += value.slice(last, i) + rep;
      last = i + 1;
    }
  }
  return last === 0 ? value : out + value.slice(last);
}

/** Escape de atributo em C14N: &, <, ", TAB, LF e CR. */
export function escapeAttr(value: string): string {
  return value.replace(/[&<"\t\n\r]/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '"':
        return '&quot;';
      case '\t':
        return '&#x9;';
      case '\n':
        return '&#xA;';
      default:
        return '&#xD;';
    }
  });
}

/** Caracteres que o XML 1.0 não permite (controle, exceto TAB/LF/CR). */
const INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

export type Value = string | number | null | undefined | false;

/** Elemento simples. Valor vazio, nulo ou `false` omite o elemento (campo opcional). */
export function leaf(name: string, value: Value): string {
  if (value === null || value === undefined || value === false || value === '') return '';
  const text = String(value);
  if (INVALID.test(text)) throw new RangeError(`${name}: caractere inválido em XML`);
  return `<${name}>${escapeText(text)}</${name}>`;
}

/** Grupo. Sem filhos não vazios, o grupo é omitido. */
export function group(name: string, ...children: string[]): string {
  const content = children.join('');
  return content ? `<${name}>${content}</${name}>` : '';
}

/** Grupo obrigatório: emitido mesmo vazio (`<x></x>`, forma canônica). */
export function groupRequired(name: string, attrs: Record<string, string>, ...children: string[]): string {
  // C14N ordena atributos sem namespace pelo nome.
  const a = Object.keys(attrs)
    .sort()
    .map((k) => ` ${k}="${escapeAttr(attrs[k]!)}"`)
    .join('');
  return `<${name}${a}>${children.join('')}</${name}>`;
}
