/**
 * Validador do subconjunto de JSON Schema (2020-12) que as ferramentas deste
 * servidor usam nos seus `inputSchema`: `type` (um ou vários), `properties`,
 * `required`, `additionalProperties: false`, `enum`, `pattern`, tamanhos de
 * texto e de lista, `minimum`/`maximum` e `items`. O que o servidor anuncia em
 * `tools/list` é exatamente o que ele confere aqui antes de executar.
 */
export type TipoJson = 'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array';

export interface Esquema {
  type: TipoJson | readonly TipoJson[];
  description?: string;
  enum?: readonly string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  items?: Esquema;
  minItems?: number;
  maxItems?: number;
  properties?: Readonly<Record<string, Esquema>>;
  required?: readonly string[];
  /** Só `false` é conferido: sem ele, o objeto aceita qualquer outra chave. */
  additionalProperties?: false;
}

export type EsquemaObjeto = Esquema & { type: 'object' };

const MAXIMO_DE_ERROS = 20;

function ehTipo(tipo: TipoJson, v: unknown): boolean {
  switch (tipo) {
    case 'string':
      return typeof v === 'string';
    case 'integer':
      return typeof v === 'number' && Number.isSafeInteger(v);
    case 'number':
      return typeof v === 'number' && Number.isFinite(v);
    case 'boolean':
      return typeof v === 'boolean';
    case 'array':
      return Array.isArray(v);
    case 'object':
      return typeof v === 'object' && v !== null && !Array.isArray(v);
  }
}

const NOMES: Record<TipoJson, string> = {
  string: 'texto',
  integer: 'número inteiro',
  number: 'número',
  boolean: 'true ou false',
  object: 'objeto',
  array: 'lista',
};

function conferir(e: Esquema, v: unknown, caminho: string, erros: string[]): void {
  if (erros.length >= MAXIMO_DE_ERROS) return;
  const tipos = typeof e.type === 'string' ? [e.type] : e.type;
  if (!tipos.some((t) => ehTipo(t, v))) {
    erros.push(`${caminho}: deve ser ${tipos.map((t) => NOMES[t]).join(' ou ')}`);
    return;
  }
  if (typeof v === 'string') {
    if (e.enum && !e.enum.includes(v)) erros.push(`${caminho}: deve ser um de ${e.enum.map((x) => `"${x}"`).join(', ')}`);
    if (e.minLength !== undefined && v.length < e.minLength) erros.push(`${caminho}: no mínimo ${e.minLength} caractere(s)`);
    if (e.maxLength !== undefined && v.length > e.maxLength) erros.push(`${caminho}: no máximo ${e.maxLength} caractere(s)`);
    else if (e.pattern !== undefined && !new RegExp(e.pattern, 'u').test(v)) erros.push(`${caminho}: fora do formato esperado (${e.pattern})`);
  } else if (typeof v === 'number') {
    if (e.minimum !== undefined && v < e.minimum) erros.push(`${caminho}: no mínimo ${e.minimum}`);
    if (e.maximum !== undefined && v > e.maximum) erros.push(`${caminho}: no máximo ${e.maximum}`);
  } else if (Array.isArray(v)) {
    if (e.minItems !== undefined && v.length < e.minItems) erros.push(`${caminho}: no mínimo ${e.minItems} item(ns)`);
    if (e.maxItems !== undefined && v.length > e.maxItems) erros.push(`${caminho}: no máximo ${e.maxItems} item(ns)`);
    else if (e.items) for (const [i, item] of v.entries()) conferir(e.items, item, `${caminho}[${i}]`, erros);
  } else if (typeof v === 'object' && v !== null) {
    const objeto = v as Record<string, unknown>;
    const props = e.properties ?? {};
    for (const nome of e.required ?? []) {
      if (!Object.hasOwn(objeto, nome) || objeto[nome] === undefined) erros.push(`${caminho ? caminho + '.' : ''}${nome}: obrigatório`);
    }
    for (const nome of Object.keys(objeto)) {
      if (erros.length >= MAXIMO_DE_ERROS) break;
      const filho = caminho ? `${caminho}.${nome}` : nome;
      if (Object.hasOwn(props, nome)) conferir(props[nome]!, objeto[nome], filho, erros);
      else if (e.additionalProperties === false) erros.push(`${rotulo(filho)}: campo desconhecido${sugestao(nome, Object.keys(props))}`);
    }
  }
}

/** O nome do campo vem de quem chamou: vai para a mensagem cortado e sem caracteres de controle. */
function rotulo(caminho: string): string {
  const limpo = caminho.replace(/[\u0000-\u001f\u007f]/g, '?');
  return limpo.length > 120 ? `${limpo.slice(0, 120)}…` : limpo;
}

function sugestao(nome: string, conhecidos: string[]): string {
  const alvo = nome.toLowerCase();
  const parecido = conhecidos.find((c) => c.toLowerCase() === alvo) ?? conhecidos.find((c) => c.toLowerCase().startsWith(alvo.slice(0, 4)) && alvo.length >= 4);
  return parecido ? ` (você quis dizer "${parecido}"?)` : '';
}

/** Erros de `valor` contra o esquema, um por linha, com o caminho do campo. Vazio se estiver tudo certo. */
export function validar(esquema: Esquema, valor: unknown): string[] {
  const erros: string[] = [];
  conferir(esquema, valor, '', erros);
  return erros.map((m) => (m.startsWith(': ') ? `argumentos${m}` : m));
}
