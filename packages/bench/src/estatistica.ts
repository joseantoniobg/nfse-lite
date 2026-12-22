/** Mediana e percentis por interpolação linear (o mesmo método do numpy). */
export function percentil(valores: readonly number[], p: number): number {
  if (!valores.length) return Number.NaN;
  const v = [...valores].sort((a, b) => a - b);
  const i = (v.length - 1) * p;
  const baixo = Math.floor(i);
  const alto = Math.ceil(i);
  return v[baixo]! + (v[alto]! - v[baixo]!) * (i - baixo);
}

export const mediana = (valores: readonly number[]) => percentil(valores, 0.5);

export interface Resumo {
  mediana: number;
  p95: number;
  min: number;
  max: number;
  n: number;
}

export function resumir(valores: readonly number[]): Resumo {
  return { mediana: mediana(valores), p95: percentil(valores, 0.95), min: Math.min(...valores), max: Math.max(...valores), n: valores.length };
}
