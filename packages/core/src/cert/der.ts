/**
 * Leitor ASN.1 mínimo: só o necessário para PKCS#12, PKCS#8 e X.509.
 * Aceita DER e também BER com comprimento indefinido e OCTET STRING
 * construída, que aparecem em .pfx exportados por alguns sistemas.
 */

export const TAG = {
  BOOLEAN: 0x01,
  INTEGER: 0x02,
  BIT_STRING: 0x03,
  OCTET_STRING: 0x04,
  NULL: 0x05,
  OID: 0x06,
  UTF8_STRING: 0x0c,
  PRINTABLE_STRING: 0x13,
  IA5_STRING: 0x16,
  BMP_STRING: 0x1e,
  SEQUENCE: 0x30,
  SET: 0x31,
} as const;

export interface Node {
  /** Byte de identificação completo (classe + construído + número). */
  readonly tag: number;
  readonly constructed: boolean;
  /** Bytes do conteúdo (para comprimento indefinido, sem os dois zeros finais). */
  readonly content: Uint8Array;
  /** Início e fim do elemento inteiro (cabeçalho + conteúdo) no buffer de origem. */
  readonly start: number;
  readonly end: number;
  readonly source: Uint8Array;
}

export class Asn1Error extends Error {
  override readonly name = 'Asn1Error';
}

function readHeader(buf: Uint8Array, pos: number): { tag: number; len: number; headerEnd: number } {
  if (pos + 2 > buf.length) throw new Asn1Error('ASN.1 truncado');
  const tag = buf[pos]!;
  if ((tag & 0x1f) === 0x1f) throw new Asn1Error('tag de número alto não suportada');
  let p = pos + 1;
  const first = buf[p++]!;
  if (first < 0x80) return { tag, len: first, headerEnd: p };
  if (first === 0x80) {
    if ((tag & 0x20) === 0) throw new Asn1Error('comprimento indefinido em tipo primitivo');
    return { tag, len: -1, headerEnd: p };
  }
  const n = first & 0x7f;
  if (n > 4 || p + n > buf.length) throw new Asn1Error('comprimento inválido');
  let len = 0;
  for (let i = 0; i < n; i++) len = len * 256 + buf[p++]!;
  return { tag, len, headerEnd: p };
}

/** Lê o elemento que começa em `pos`. */
export function read(buf: Uint8Array, pos = 0): Node {
  const { tag, len, headerEnd } = readHeader(buf, pos);
  const constructed = (tag & 0x20) !== 0;
  if (len >= 0) {
    const end = headerEnd + len;
    if (end > buf.length) throw new Asn1Error('ASN.1 truncado');
    return { tag, constructed, content: buf.subarray(headerEnd, end), start: pos, end, source: buf };
  }
  // Comprimento indefinido: percorre os filhos até o marcador 00 00.
  let p = headerEnd;
  for (;;) {
    if (p + 2 > buf.length) throw new Asn1Error('ASN.1 indefinido sem fim');
    if (buf[p] === 0 && buf[p + 1] === 0) break;
    p = read(buf, p).end;
  }
  return { tag, constructed, content: buf.subarray(headerEnd, p), start: pos, end: p + 2, source: buf };
}

/** Lê um elemento que deve ocupar o buffer inteiro. */
export function parse(buf: Uint8Array): Node {
  const node = read(buf, 0);
  if (node.end !== buf.length) throw new Asn1Error('bytes sobrando depois do ASN.1');
  return node;
}

export function children(node: Node): Node[] {
  if (!node.constructed) throw new Asn1Error('elemento primitivo não tem filhos');
  const out: Node[] = [];
  const buf = node.content;
  let p = 0;
  while (p < buf.length) {
    const child = read(buf, p);
    out.push(child);
    p = child.end;
  }
  return out;
}

/** Bytes do elemento inteiro, com cabeçalho (útil para reaproveitar DER original). */
export function raw(node: Node): Uint8Array {
  return node.source.subarray(node.start, node.end);
}

export function expect(node: Node | undefined, tag: number, what: string): Node {
  if (!node) throw new Asn1Error(`${what}: ausente`);
  // OCTET STRING construída (BER) tem o bit 0x20 ligado.
  const base = tag === TAG.OCTET_STRING ? node.tag & ~0x20 : node.tag;
  if (base !== tag) throw new Asn1Error(`${what}: tag 0x${node.tag.toString(16)} inesperada`);
  return node;
}

export function seq(node: Node | undefined, what: string): Node[] {
  return children(expect(node, TAG.SEQUENCE, what));
}

/** Conteúdo de uma OCTET STRING, juntando os pedaços se ela for construída. */
export function octets(node: Node | undefined, what = 'OCTET STRING'): Uint8Array {
  const n = expect(node, TAG.OCTET_STRING, what);
  if (!n.constructed) return n.content;
  return concat(children(n).map((c) => octets(c, what)));
}

/** Conteúdo de um elemento [n] com tag implícita sobre OCTET STRING. */
export function implicitOctets(node: Node): Uint8Array {
  if (!node.constructed) return node.content;
  return concat(children(node).map((c) => octets(c)));
}

export function integer(node: Node | undefined, what = 'INTEGER'): number {
  const c = expect(node, TAG.INTEGER, what).content;
  if (c.length === 0 || c.length > 6) throw new Asn1Error(`${what}: fora do intervalo`);
  let v = 0;
  for (const b of c) v = v * 256 + b;
  if (c[0]! & 0x80) throw new Asn1Error(`${what}: negativo`);
  return v;
}

export function oid(node: Node | undefined, what = 'OID'): string {
  const c = expect(node, TAG.OID, what).content;
  if (c.length === 0) throw new Asn1Error(`${what}: vazio`);
  const parts: number[] = [];
  let v = 0;
  for (let i = 0; i < c.length; i++) {
    v = v * 128 + (c[i]! & 0x7f);
    if ((c[i]! & 0x80) === 0) {
      if (parts.length === 0) {
        const first = v < 80 ? Math.floor(v / 40) : 2;
        parts.push(first, v - first * 40);
      } else parts.push(v);
      v = 0;
    }
  }
  return parts.join('.');
}

/** [n] com tag de contexto (explícita ou implícita). */
export function isContext(node: Node | undefined, n: number): node is Node {
  return !!node && (node.tag & 0xc0) === 0x80 && (node.tag & 0x1f) === n;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0]!;
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
