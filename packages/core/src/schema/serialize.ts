/**
 * Serializa um objeto num elemento XML segundo o descritor gerado dos XSDs:
 * ordem de schema, forma canônica (C14N) e validação das regras do XSD
 * (obrigatoriedade, escolhas, quantidade, enumeração, padrão e tamanho).
 * Junta todos os erros antes de falhar, com o caminho de cada campo.
 */
import type { ComplexDef, ParticleDef, SchemaDef, SimpleDef } from './model.ts';
import { escapeAttr, escapeText } from '../xml/writer.ts';

export type RegraLeiaute =
  | 'obrigatorio'
  | 'desconhecido'
  | 'escolha'
  | 'quantidade'
  | 'enumeracao'
  | 'padrao'
  | 'tamanho'
  | 'tipo'
  | 'caractere';

export interface ErroLeiaute {
  /** Caminho do campo, por exemplo `infDPS.prest.CNPJ` ou `infDPS.serv.cServ.cTribNac`. */
  readonly caminho: string;
  readonly regra: RegraLeiaute;
  readonly mensagem: string;
}

export class ErroValidacao extends Error {
  override readonly name = 'ErroValidacao';
  readonly erros: readonly ErroLeiaute[];
  constructor(erros: ErroLeiaute[]) {
    const lista = erros.slice(0, 5).map((e) => `${e.caminho}: ${e.mensagem}`);
    super(`${erros.length} erro(s) de leiaute: ${lista.join('; ')}${erros.length > 5 ? '; ...' : ''}`);
    this.erros = erros;
  }
}

/** Converte a sintaxe de regex do XSD para JS: no XSD, ^ e $ fora de classe são literais. */
export function xsdRegex(pattern: string): RegExp {
  let out = '';
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === '\\') {
      out += ch + (pattern[i + 1] ?? '');
      i++;
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
      out += ch;
    } else if (ch === '[') {
      inClass = true;
      out += ch;
    } else if (ch === '^' || ch === '$') {
      out += '\\' + ch;
    } else out += ch;
  }
  return new RegExp(`^(?:${out})$`, 'u');
}

const regexCache = new Map<string, RegExp>();
function regex(p: string): RegExp {
  let r = regexCache.get(p);
  if (!r) regexCache.set(p, (r = xsdRegex(p)));
  return r;
}

// Caracteres que o XML 1.0 não permite.
const INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

function vazio(v: unknown): boolean {
  return v === undefined || v === null || v === '';
}

function distancia(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1]!.toLowerCase() === b[j - 1]!.toLowerCase() ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length]!;
}

function keysOf(p: ParticleDef, out: string[] = []): string[] {
  if (p[0] === 'e') out.push(p[1]);
  else if (p[0] !== 'g') for (const i of p[3]) keysOf(i, out);
  return out;
}

class Writer {
  readonly erros: ErroLeiaute[] = [];
  private readonly keyCache = new WeakMap<ParticleDef, string[]>();
  private readonly schema: SchemaDef;
  constructor(schema: SchemaDef) {
    this.schema = schema;
  }

  erro(path: readonly string[], regra: RegraLeiaute, mensagem: string): void {
    this.erros.push({ caminho: path.join('.'), regra, mensagem });
  }

  private keys(p: ParticleDef): string[] {
    let k = this.keyCache.get(p);
    if (!k) this.keyCache.set(p, (k = keysOf(p)));
    return k;
  }

  simple(typeName: string, value: unknown, path: readonly string[]): string | undefined {
    let s: string;
    if (typeof value === 'string') s = value;
    else if (typeof value === 'number' && Number.isFinite(value)) s = String(value);
    else if (typeof value === 'bigint') s = String(value);
    else {
      this.erro(path, 'tipo', `esperado texto, recebido ${value === null ? 'null' : typeof value}`);
      return undefined;
    }
    if (INVALID.test(s)) {
      this.erro(path, 'caractere', 'contém caractere de controle que o XML não permite');
      return undefined;
    }
    const def: SimpleDef | undefined = this.schema.s[typeName];
    if (!def) return s; // xs:string sem restrição
    if (def.e && !def.e.includes(s)) {
      const opcoes = def.e.length <= 12 ? def.e.join(', ') : `${def.e.slice(0, 12).join(', ')}, ...`;
      this.erro(path, 'enumeracao', `"${s}" não é um valor permitido (${opcoes})`);
    }
    if (def.l !== undefined || def.mn !== undefined || def.mx !== undefined) {
      const len = [...s].length;
      if (def.l !== undefined && len !== def.l) this.erro(path, 'tamanho', `deve ter ${def.l} caracteres (tem ${len})`);
      if (def.mn !== undefined && len < def.mn) this.erro(path, 'tamanho', `deve ter no mínimo ${def.mn} caracteres (tem ${len})`);
      if (def.mx !== undefined && len > def.mx) this.erro(path, 'tamanho', `deve ter no máximo ${def.mx} caracteres (tem ${len})`);
    }
    if (def.p) {
      for (const level of def.p) {
        if (!level.some((p) => regex(p).test(s))) {
          const fora = /[^\u0000-\u00ff]/u.exec(s);
          const dica = fora && level.some((p) => p.includes('ÿ')) ? ` (o caractere "${fora[0]}" está fora do Latin-1 aceito pelo leiaute)` : '';
          this.erro(path, 'padrao', `"${s.length > 60 ? s.slice(0, 57) + '...' : s}" não segue o formato do leiaute${dica}`);
          break;
        }
      }
    }
    return s; // com erro registrado, o XML só sai por analisarElemento
  }

  complex(name: string, typeName: string, value: unknown, path: readonly string[]): string {
    const def: ComplexDef | undefined = this.schema.c[typeName];
    if (!def) {
      const s = this.simple(typeName, value, path);
      return s === undefined ? '' : `<${name}>${escapeText(s)}</${name}>`;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this.erro(path, 'tipo', `esperado um objeto (grupo ${name})`);
      return '';
    }
    const obj = value as Record<string, unknown>;
    const used = new Set<string>();
    let attrs = '';
    if (def.a) {
      // C14N: atributos sem namespace em ordem alfabética.
      for (const [an, at, req] of [...def.a].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
        used.add(an);
        const v = obj[an];
        if (vazio(v)) {
          if (req) this.erro([...path, an], 'obrigatorio', 'atributo obrigatório');
          continue;
        }
        const s = this.simple(at, v, [...path, an]);
        if (s !== undefined) attrs += ` ${an}="${escapeAttr(s)}"`;
      }
    }
    const content = def.c ? this.particle(def.c, obj, path, used) : '';
    for (const k of Object.keys(obj)) {
      if (used.has(k) || obj[k] === undefined) continue;
      const candidatos = [...(def.c ? this.keys(def.c) : []), ...(def.a ?? []).map((a) => a[0])];
      const sugestao = candidatos.map((c) => [c, distancia(k, c)] as const).sort((a, b) => a[1] - b[1])[0];
      const dica = sugestao && sugestao[1] <= Math.max(1, Math.floor(k.length / 3)) ? `; você quis dizer "${sugestao[0]}"?` : '';
      this.erro([...path, k], 'desconhecido', `campo não existe no leiaute ${this.schema.versao}${dica}`);
    }
    return `<${name}${attrs}>${content}</${name}>`;
  }

  private present(p: ParticleDef, obj: Record<string, unknown>): boolean {
    return this.keys(p).some((k) => !vazio(obj[k]));
  }

  particle(p: ParticleDef, obj: Record<string, unknown>, path: readonly string[], used: Set<string>): string {
    switch (p[0]) {
      case 'g':
        return ''; // a assinatura é acrescentada depois, por assinarDocumento
      case 'e': {
        const [, name, type, min, max] = p;
        used.add(name);
        const v = obj[name];
        const items = vazio(v) ? [] : Array.isArray(v) ? v : [v];
        if (max === 1 && Array.isArray(v)) this.erro([...path, name], 'quantidade', 'aceita um único valor, não uma lista');
        else if (items.length < min) {
          this.erro([...path, name], 'obrigatorio', min === 1 ? 'campo obrigatório' : `exige ao menos ${min} itens`);
        } else if (max !== -1 && items.length > max) {
          this.erro([...path, name], 'quantidade', `aceita no máximo ${max} itens (recebeu ${items.length})`);
        }
        let out = '';
        items.forEach((item, i) => {
          const itemPath = max === 1 ? [...path, name] : [...path, `${name}[${i}]`];
          out += this.complex(name, type, item, itemPath);
        });
        return out;
      }
      case 's': {
        let out = '';
        for (const item of p[3]) out += this.particle(item, obj, path, used);
        return out;
      }
      case 'c': {
        const branches = p[3];
        const chosen = branches.filter((b) => this.present(b, obj));
        for (const k of this.keys(p)) used.add(k);
        const nomes = branches.map((b) => this.keys(b).join('+')).join(', ');
        if (chosen.length > 1) {
          this.erro(path, 'escolha', `informe apenas um entre: ${chosen.map((b) => this.keys(b).join('+')).join(', ')}`);
        } else if (chosen.length === 0 && p[1] > 0) {
          this.erro(path, 'escolha', `informe um entre: ${nomes}`);
        }
        let out = '';
        for (const b of chosen) out += this.particle(b, obj, path, used);
        return out;
      }
    }
  }
}

/**
 * Serializa `valor` como o elemento `nome` do tipo `tipo` (por exemplo
 * `infDPS` / `TCInfDPS`). Devolve o XML canônico ou lança ErroValidacao.
 */
export function serializarElemento(schema: SchemaDef, nome: string, tipo: string, valor: unknown): string {
  const w = new Writer(schema);
  const xml = w.complex(nome, tipo, valor, [nome]);
  if (w.erros.length) throw new ErroValidacao(w.erros);
  return xml;
}

/** Valida sem lançar: devolve a lista de erros (vazia se estiver tudo certo). */
export function validarElemento(schema: SchemaDef, nome: string, tipo: string, valor: unknown): readonly ErroLeiaute[] {
  return analisarElemento(schema, nome, tipo, valor).erros;
}

/**
 * Serializa e valida sem lançar. Com erros, o XML é o "melhor esforço" (pode
 * ser inválido): serve para diagnóstico e para os testes contra o xmllint.
 */
export function analisarElemento(schema: SchemaDef, nome: string, tipo: string, valor: unknown): { xml: string; erros: readonly ErroLeiaute[] } {
  const w = new Writer(schema);
  const xml = w.complex(nome, tipo, valor, [nome]);
  return { xml, erros: w.erros };
}

/** Tipo do primeiro filho do elemento raiz (por exemplo TCDPS -> infDPS / TCInfDPS). */
export function elementoAssinado(schema: SchemaDef, raiz: string): { nome: string; tipo: string } {
  const tipoRaiz = schema.r[raiz];
  const c = tipoRaiz ? schema.c[tipoRaiz]?.c : undefined;
  const first = c && c[0] === 's' ? c[3][0] : undefined;
  if (!first || first[0] !== 'e') throw new Error(`raiz ${raiz} sem elemento assinável`);
  return { nome: first[1], tipo: first[2] };
}
