/**
 * Gera, a partir dos XSDs oficiais em spec/xsd/<versão>:
 * - packages/core/src/schema/generated/v<versão>.schema.ts: descritor compacto
 *   usado em runtime pelo serializador e validador;
 * - packages/core/src/schema/generated/v<versão>.types.ts: tipos TS (somem na
 *   compilação), com a documentação oficial de cada campo em JSDoc.
 *
 *   node tools/xsd-codegen/index.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { loadSchema, type Particle, type Schema, type SimpleType } from './xsd.ts';
import { corrigirPadrao } from './quirks.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'packages', 'core', 'src', 'schema', 'generated');
const VERSIONS = ['1.01', '1.02'] as const;
const ROOTS = ['DPS', 'pedRegEvento', 'NFSe', 'evento'] as const;

const HEADER = (v: string, what: string) =>
  `// Gerado por tools/xsd-codegen a partir de spec/xsd/${v}. Não edite: rode \`pnpm codegen\`.\n// ${what}\n`;

const correcoes: string[] = [];

/** Junta as facetas de um tipo simples com as da base (quando a base é outro T*). */
function flatten(schema: Schema, st: SimpleType, depth = 0): SimpleType {
  if (!st.base.startsWith('T')) return st;
  if (depth > 10) throw new Error(`${st.name}: herança circular`);
  const base = schema.simple.get(st.base);
  if (!base) throw new Error(`${st.name}: base ${st.base} não encontrada`);
  const b = flatten(schema, base, depth + 1);
  const out: SimpleType = {
    ...b,
    name: st.name,
    doc: st.doc || b.doc,
    enums: st.enums.length ? st.enums : b.enums,
    // Padrões de níveis diferentes da herança se somam (E).
    patterns: [...b.patterns, ...st.patterns],
  };
  for (const k of ['length', 'minLength', 'maxLength'] as const) if (st[k] !== undefined) out[k] = st[k];
  return out;
}

function reachable(schema: Schema): { simple: Set<string>; complex: Set<string> } {
  const simple = new Set<string>();
  const complex = new Set<string>();
  const visitType = (t: string) => {
    if (schema.complex.has(t)) {
      if (complex.has(t)) return;
      complex.add(t);
      const ct = schema.complex.get(t)!;
      ct.attrs.forEach((a) => simple.add(a.type));
      if (ct.content) visitParticle(ct.content);
    } else simple.add(t);
  };
  const visitParticle = (p: Particle) => {
    if (p.kind === 'element') visitType(p.type);
    else if (p.kind !== 'signature') p.items.forEach(visitParticle);
  };
  for (const r of ROOTS) visitType(schema.elements.get(r)!);
  return { simple, complex };
}

function encodeParticle(p: Particle): unknown {
  if (p.kind === 'element') return ['e', p.name, p.type, p.min, p.max];
  if (p.kind === 'signature') return ['g', p.min, p.max];
  return [p.kind === 'sequence' ? 's' : 'c', p.min, p.max, p.items.map(encodeParticle)];
}

function emitSchema(v: string, schema: Schema): Record<string, unknown> {
  const { simple, complex } = reachable(schema);
  const s: Record<string, Record<string, unknown>> = {};
  for (const name of [...simple].sort()) {
    if (name.startsWith('xs:')) {
      s[name] = {};
      continue;
    }
    const st = flatten(schema, schema.simple.get(name)!);
    const d: Record<string, unknown> = {};
    if (st.enums.length) d.e = st.enums.map((e) => e.value);
    if (st.patterns.length) {
      d.p = st.patterns.map((lvl) =>
        lvl.map((p) => {
          const c = corrigirPadrao(p);
          if (c !== p) correcoes.push(`v${v} ${name}: ${p} -> ${c}`);
          return c;
        }),
      );
    }
    if (st.length !== undefined) d.l = st.length;
    if (st.minLength !== undefined) d.mn = st.minLength;
    if (st.maxLength !== undefined) d.mx = st.maxLength;
    s[name] = d;
  }
  const c: Record<string, Record<string, unknown>> = {};
  for (const name of [...complex].sort()) {
    const ct = schema.complex.get(name)!;
    const d: Record<string, unknown> = {};
    if (ct.attrs.length) d.a = ct.attrs.map((a) => [a.name, a.type, a.required ? 1 : 0]);
    if (ct.content) d.c = encodeParticle(ct.content);
    c[name] = d;
  }
  const r = Object.fromEntries(ROOTS.map((n) => [n, schema.elements.get(n)!]));
  return { ns: schema.targetNamespace, versao: v, r, s, c };
}

/** O módulo do descritor: JSON em Brotli e base64 (a versão legível fica no .schema.json ao lado). */
function emitSchemaModulo(v: string, def: Record<string, unknown>): string {
  const json = JSON.stringify(def);
  const dados = brotliCompressSync(Buffer.from(json), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: json.length },
  }).toString('base64');
  return (
    HEADER(v, `Descritor de leiaute usado em runtime pelo serializador, em JSON comprimido (Brotli, base64).\n// Versão legível: v${v.replace('.', '_')}.schema.json.`) +
    `import type { SchemaDef } from '../model.ts';\nimport { lerCompacto } from '../compacto.ts';\n\n` +
    `export const schema: SchemaDef = lerCompacto('${dados}');\n`
  );
}

// ---------- tipos ----------

function jsdoc(text: string, indent = ''): string {
  const t = text.trim().replace(/\*\//g, '*\\/');
  if (!t) return '';
  const lines = t.split('\n').map((l) => l.trim());
  if (lines.length === 1) return `${indent}/** ${lines[0]} */\n`;
  return `${indent}/**\n${lines.map((l) => `${indent} * ${l}`).join('\n')}\n${indent} */\n`;
}

function simpleDocs(st: SimpleType): string {
  const parts = [st.doc];
  if (st.enums.length) parts.push(...st.enums.map((e) => `- \`${e.value}\`${e.doc ? `: ${e.doc}` : ''}`));
  const facets: string[] = [];
  if (st.length !== undefined) facets.push(`tamanho ${st.length}`);
  if (st.minLength !== undefined || st.maxLength !== undefined) facets.push(`tamanho ${st.minLength ?? 0} a ${st.maxLength ?? '∞'}`);
  const pat = st.patterns.map((lvl) => lvl.join(' | ')).join(' E ');
  if (pat && pat.length < 120) facets.push(`padrão \`${pat}\``);
  if (facets.length) parts.push(`(${facets.join('; ')})`);
  return parts.filter(Boolean).join('\n');
}

const tsString = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Chaves (nomes de elemento) que uma partícula pode produzir no objeto. */
function keysOf(p: Particle): string[] {
  if (p.kind === 'element') return [p.name];
  if (p.kind === 'signature') return [];
  return p.items.flatMap(keysOf);
}

function fieldType(schema: Schema, p: Extract<Particle, { kind: 'element' }>): string {
  const t = p.type.startsWith('xs:') ? 'string' : p.type;
  return p.max === 1 ? t : `${t}[]`;
}

/** Expressão de tipo TS para uma partícula, como "forma" de objeto. */
function shape(schema: Schema, p: Particle, optional: boolean, indent: string): string {
  if (p.kind === 'signature') return '{}';
  if (p.kind === 'element') {
    const opt = optional || p.min === 0;
    return `{\n${jsdoc(p.doc, indent + '  ')}${indent}  ${p.name}${opt ? '?' : ''}: ${fieldType(schema, p)}${opt ? ' | undefined' : ''};\n${indent}}`;
  }
  if (p.max !== 1) throw new Error('sequence/choice repetida não suportada');
  const opt = optional || p.min === 0;
  if (p.kind === 'sequence') {
    const plain = p.items.filter((i) => i.kind === 'element') as Extract<Particle, { kind: 'element' }>[];
    const groups = p.items.filter((i) => i.kind === 'sequence' || i.kind === 'choice');
    const fields = plain
      .map((i) => {
        const o = opt || i.min === 0;
        return `${jsdoc(i.doc, indent + '  ')}${indent}  ${i.name}${o ? '?' : ''}: ${fieldType(schema, i)}${o ? ' | undefined' : ''};\n`;
      })
      .join('');
    const base = `{\n${fields}${indent}}`;
    if (!groups.length) return base;
    return [base, ...groups.map((g) => `(${shape(schema, g, opt, indent)})`)].join(' & ');
  }
  // choice: cada alternativa proíbe as chaves das outras
  const all = keysOf(p);
  const branches = p.items.map((b) => {
    const own = new Set(keysOf(b));
    const never = all.filter((k) => !own.has(k)).map((k) => `${k}?: never`);
    const body = shape(schema, b, false, indent + '  ');
    return never.length ? `(${body} & { ${never.join('; ')} })` : body;
  });
  if (opt) branches.push(`{ ${all.map((k) => `${k}?: never`).join('; ')} }`);
  return branches.join(`\n${indent}  | `);
}

function emitTypes(v: string, schema: Schema): string {
  const { simple, complex } = reachable(schema);
  let out = HEADER(v, 'Tipos TS do leiaute, com a documentação oficial. Só tipos: custo zero em runtime.') + '\n';
  for (const name of [...simple].sort()) {
    if (name.startsWith('xs:')) continue;
    const st = flatten(schema, schema.simple.get(name)!);
    const t = st.enums.length ? st.enums.map((e) => tsString(e.value)).join(' | ') : 'string';
    out += jsdoc(simpleDocs(st)) + `export type ${name} = ${t};\n\n`;
  }
  for (const name of [...complex].sort()) {
    const ct = schema.complex.get(name)!;
    const attrs = ct.attrs.map((a) => `${jsdoc(a.doc, '  ')}  ${a.name}${a.required ? '' : '?'}: ${a.type}${a.required ? '' : ' | undefined'};\n`).join('');
    const own = new Set(ct.content ? keysOf(ct.content) : []);
    for (const a of ct.attrs) if (own.has(a.name)) throw new Error(`${name}: atributo ${a.name} colide com elemento`);
    const attrShape = attrs ? `{\n${attrs}}` : '';
    const body = ct.content ? shape(schema, ct.content, false, '') : '{}';
    out += jsdoc(ct.doc) + `export type ${name} = ${attrShape ? `${attrShape} & ` : ''}${body};\n\n`;
  }
  for (const r of ROOTS) out += `/** Elemento raiz \`${r}\`. */\nexport type ${r} = ${schema.elements.get(r)};\n`;
  return out;
}

// --conferir: compara o gerado com o versionado sem escrever. O descritor é
// comparado descomprimido, porque o Brotli pode sair diferente entre versões do Node.
const conferir = process.argv.includes('--conferir');
const divergentes: string[] = [];
mkdirSync(OUT, { recursive: true });
for (const v of VERSIONS) {
  const dir = join(ROOT, 'spec', 'xsd', v);
  const files = ROOTS.map((r) => join(dir, `${r}_v${v}.xsd`));
  const schema = loadSchema(files);
  const id = v.replace('.', '_');
  const def = emitSchema(v, schema);
  const legivel = JSON.stringify(def, null, 1) + '\n';
  const tipos = emitTypes(v, schema);
  const arq = (ext: string) => join(OUT, `v${id}.${ext}`);
  if (conferir) {
    const atual = existsSync(arq('schema.ts')) ? /lerCompacto\('([^']+)'\)/.exec(readFileSync(arq('schema.ts'), 'utf8'))?.[1] : undefined;
    // O módulo inteiro precisa ser o esperado (só os bytes Brotli podem variar), e os dados, o descritor.
    const semDados = (t: string) => t.replace(/lerCompacto\('[^']*'\)/, "lerCompacto('')");
    let okModulo = !!atual && semDados(readFileSync(arq('schema.ts'), 'utf8')) === semDados(emitSchemaModulo(v, def));
    try {
      okModulo &&= isDeepStrictEqual(JSON.parse(brotliDecompressSync(Buffer.from(atual!, 'base64')).toString('utf8')), def);
    } catch {
      okModulo = false; // dados corrompidos
    }
    for (const [nome, ok] of [
      ['schema.ts', okModulo],
      ['schema.json', existsSync(arq('schema.json')) && readFileSync(arq('schema.json'), 'utf8') === legivel],
      ['types.ts', existsSync(arq('types.ts')) && readFileSync(arq('types.ts'), 'utf8') === tipos],
    ] as const)
      if (!ok) divergentes.push(`v${id}.${nome}`);
    continue;
  }
  writeFileSync(arq('schema.ts'), emitSchemaModulo(v, def));
  writeFileSync(arq('schema.json'), legivel);
  writeFileSync(arq('types.ts'), tipos);
  const { simple, complex } = reachable(schema);
  console.log(`v${v}: ${simple.size} tipos simples, ${complex.size} tipos complexos`);
}
if (conferir) {
  console.log(divergentes.length ? `código gerado DESATUALIZADO: ${divergentes.join(', ')} (rode pnpm codegen)` : 'código gerado do leiaute em dia');
  process.exit(divergentes.length ? 1 : 0);
}
for (const c of correcoes) console.log(`  correção de padrão: ${c}`);
