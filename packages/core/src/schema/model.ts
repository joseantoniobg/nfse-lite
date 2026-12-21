/**
 * Formato do descritor de leiaute gerado a partir dos XSDs. Compacto de
 * propósito: é o que vai para o runtime (a documentação fica só nos tipos).
 */

/**
 * Tipo simples: e = enumeração; p = padrões, um grupo por nível de herança
 * (OU dentro do grupo, E entre grupos); l = tamanho; mn/mx = mínimo/máximo.
 */
export interface SimpleDef {
  readonly e?: readonly string[];
  readonly p?: readonly (readonly string[])[];
  readonly l?: number;
  readonly mn?: number;
  readonly mx?: number;
}

/**
 * Partícula: ['e', nome, tipo, min, max] elemento; ['s' | 'c', min, max, itens]
 * sequência ou escolha; ['g', min, max] assinatura (ds:Signature). max -1 = ilimitado.
 */
export type ParticleDef =
  | readonly ['e', string, string, number, number]
  | readonly ['s' | 'c', number, number, readonly ParticleDef[]]
  | readonly ['g', number, number];

/** Tipo complexo: a = atributos [nome, tipo, obrigatório], c = conteúdo. */
export interface ComplexDef {
  readonly a?: readonly (readonly [string, string, number])[];
  readonly c?: ParticleDef;
}

export interface SchemaDef {
  readonly ns: string;
  readonly versao: string;
  /** Elemento raiz -> tipo complexo. */
  readonly r: Readonly<Record<string, string>>;
  readonly s: Readonly<Record<string, SimpleDef>>;
  readonly c: Readonly<Record<string, ComplexDef>>;
}
