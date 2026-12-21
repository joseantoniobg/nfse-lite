/**
 * Lê um conjunto de XSDs (com xs:include) e monta um modelo simples:
 * tipos simples (restrições), tipos complexos (atributos + partículas) e
 * elementos globais. Só o subconjunto de XSD usado pela NFS-e Nacional;
 * qualquer construção fora dele faz a geração falhar, em vez de gerar errado.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseXml, type XmlNode } from './xml.ts';

export interface SimpleType {
  name: string;
  doc: string;
  base: string;
  enums: { value: string; doc: string }[];
  /** Padrões por nível de herança: OU dentro de um nível, E entre níveis (regra do XSD). */
  patterns: string[][];
  length?: number;
  minLength?: number;
  maxLength?: number;
}

export type Particle =
  | { kind: 'element'; name: string; type: string; min: number; max: number; doc: string }
  | { kind: 'signature'; min: number; max: number }
  | { kind: 'sequence' | 'choice'; min: number; max: number; items: Particle[] };

export interface ComplexType {
  name: string;
  doc: string;
  attrs: { name: string; type: string; required: boolean; doc: string }[];
  content: Particle | undefined;
}

export interface Schema {
  targetNamespace: string;
  simple: Map<string, SimpleType>;
  complex: Map<string, ComplexType>;
  elements: Map<string, string>; // elemento global -> tipo
}

const XS = 'xs:';
const BUILTINS = new Set(['xs:string', 'xs:byte', 'xs:token', 'xs:decimal', 'xs:int', 'xs:date', 'xs:dateTime']);

function doc(node: XmlNode): string {
  const ann = node.children.find((c) => c.name === `${XS}annotation`);
  const d = ann?.children.filter((c) => c.name === `${XS}documentation`).map((c) => c.text.trim());
  return (d ?? []).filter(Boolean).join('\n').replace(/\s+\n/g, '\n');
}

function occurs(node: XmlNode): { min: number; max: number } {
  const min = node.attrs.minOccurs === undefined ? 1 : Number(node.attrs.minOccurs);
  const maxAttr = node.attrs.maxOccurs;
  const max = maxAttr === undefined ? 1 : maxAttr === 'unbounded' ? -1 : Number(maxAttr);
  if (!Number.isInteger(min) || !Number.isInteger(max)) throw new Error(`occurs inválido em ${node.attrs.name}`);
  return { min, max };
}

const KNOWN = new Set(
  [
    'schema', 'include', 'import', 'annotation', 'documentation', 'appinfo', 'simpleType', 'restriction', 'enumeration',
    'pattern', 'length', 'minLength', 'maxLength', 'whiteSpace', 'complexType', 'sequence', 'choice', 'element', 'attribute',
  ].map((n) => XS + n),
);

function assertKnown(node: XmlNode): void {
  if (!KNOWN.has(node.name)) throw new Error(`construção XSD não suportada: <${node.name}>`);
  for (const c of node.children) assertKnown(c);
}

export function loadSchema(rootFiles: string[]): Schema {
  const schema: Schema = { targetNamespace: '', simple: new Map(), complex: new Map(), elements: new Map() };
  const seen = new Set<string>();
  let anon = 0;

  const simpleFrom = (name: string, node: XmlNode, docText: string): SimpleType => {
    const r = node.children.find((c) => c.name === `${XS}restriction`);
    if (!r) throw new Error(`simpleType ${name} sem restriction`);
    const st: SimpleType = { name, doc: docText, base: r.attrs.base ?? 'xs:string', enums: [], patterns: [] };
    for (const f of r.children) {
      const v = f.attrs.value ?? '';
      switch (f.name) {
        case `${XS}enumeration`:
          st.enums.push({ value: v, doc: doc(f) });
          break;
        case `${XS}pattern`:
          if (!st.patterns[0]) st.patterns.push([]);
          st.patterns[0]!.push(v);
          break;
        case `${XS}length`:
          st.length = Number(v);
          break;
        case `${XS}minLength`:
          st.minLength = Number(v);
          break;
        case `${XS}maxLength`:
          st.maxLength = Number(v);
          break;
        case `${XS}whiteSpace`:
          if (v !== 'preserve') throw new Error(`${name}: whiteSpace ${v} não suportado`);
          break;
        case `${XS}annotation`:
          break;
        default:
          throw new Error(`${name}: faceta ${f.name} não suportada`);
      }
    }
    if (!BUILTINS.has(st.base) && !st.base.startsWith('T')) throw new Error(`${name}: base ${st.base} não suportada`);
    return st;
  };

  const particle = (node: XmlNode, owner: string): Particle => {
    const { min, max } = occurs(node);
    if (node.name === `${XS}element`) {
      if (node.attrs.ref) {
        if (node.attrs.ref !== 'ds:Signature') throw new Error(`${owner}: ref ${node.attrs.ref} não suportado`);
        return { kind: 'signature', min, max };
      }
      const name = node.attrs.name!;
      let type = node.attrs.type;
      if (!type) {
        const inlineSimple = node.children.find((c) => c.name === `${XS}simpleType`);
        const inlineComplex = node.children.find((c) => c.name === `${XS}complexType`);
        type = `${owner}_${name}`;
        anon++;
        if (inlineSimple) schema.simple.set(type, simpleFrom(type, inlineSimple, doc(node)));
        else if (inlineComplex) schema.complex.set(type, complexFrom(type, inlineComplex, doc(node)));
        else throw new Error(`${owner}.${name}: elemento sem tipo`);
      }
      return { kind: 'element', name, type, min, max, doc: doc(node) };
    }
    if (node.name === `${XS}sequence` || node.name === `${XS}choice`) {
      const items = node.children.filter((c) => c.name !== `${XS}annotation`).map((c) => particle(c, owner));
      return { kind: node.name === `${XS}sequence` ? 'sequence' : 'choice', min, max, items };
    }
    throw new Error(`${owner}: partícula ${node.name} não suportada`);
  };

  const complexFrom = (name: string, node: XmlNode, docText: string): ComplexType => {
    const ct: ComplexType = { name, doc: docText, attrs: [], content: undefined };
    for (const c of node.children) {
      if (c.name === `${XS}attribute`) {
        ct.attrs.push({ name: c.attrs.name!, type: c.attrs.type!, required: c.attrs.use === 'required', doc: doc(c) });
      } else if (c.name === `${XS}sequence` || c.name === `${XS}choice`) {
        if (ct.content) throw new Error(`${name}: mais de um grupo de conteúdo`);
        ct.content = particle(c, name);
      } else if (c.name !== `${XS}annotation`) {
        throw new Error(`${name}: ${c.name} não suportado em complexType`);
      }
    }
    return ct;
  };

  const load = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const root = parseXml(readFileSync(file, 'utf8'));
    if (root.name !== `${XS}schema`) throw new Error(`${file}: não é um xs:schema`);
    assertKnown(root);
    const tns = root.attrs.targetNamespace ?? '';
    if (tns === 'http://www.w3.org/2000/09/xmldsig#') return; // assinatura: tratada à parte
    if (schema.targetNamespace && tns !== schema.targetNamespace) throw new Error(`${file}: namespace ${tns} diferente`);
    schema.targetNamespace = tns;
    for (const c of root.children) {
      const name = c.attrs.name;
      switch (c.name) {
        case `${XS}include`:
          load(join(dirname(file), c.attrs.schemaLocation!));
          break;
        case `${XS}import`:
          break; // só o xmldsig, referenciado por ds:Signature
        case `${XS}simpleType`:
          schema.simple.set(name!, simpleFrom(name!, c, doc(c)));
          break;
        case `${XS}complexType`:
          schema.complex.set(name!, complexFrom(name!, c, doc(c)));
          break;
        case `${XS}element`:
          if (!c.attrs.type) throw new Error(`elemento global ${name} sem tipo nomeado`);
          schema.elements.set(name!, c.attrs.type);
          break;
        case `${XS}annotation`:
          break;
        default:
          throw new Error(`${file}: ${c.name} não suportado no topo`);
      }
    }
  };

  for (const f of rootFiles) load(f);

  // Toda referência de tipo precisa existir.
  const check = (p: Particle, owner: string) => {
    if (p.kind === 'element') {
      if (!schema.simple.has(p.type) && !schema.complex.has(p.type) && !BUILTINS.has(p.type)) {
        throw new Error(`${owner}.${p.name}: tipo ${p.type} não encontrado`);
      }
    } else if (p.kind !== 'signature') p.items.forEach((i) => check(i, owner));
  };
  for (const ct of schema.complex.values()) {
    if (ct.content) check(ct.content, ct.name);
    for (const a of ct.attrs) if (!schema.simple.has(a.type)) throw new Error(`${ct.name}@${a.name}: tipo ${a.type} não encontrado`);
  }
  void anon;
  return schema;
}
