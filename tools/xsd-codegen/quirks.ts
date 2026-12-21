// Correções aplicadas aos XSDs oficiais na geração de código.

/**
 * Correção de padrões: no XSD, ^ e $ são literais, mas o XSD v1.01 tem
 * `^0{0,4}\d{1,5}$` (série da DPS). Lido pela especificação (como faz o
 * libxml2), ele recusa qualquer série real; a SEFIN aceita "900", ou seja,
 * trata-os como âncoras. Como todo padrão XSD já é ancorado, removemos o par.
 */
export function corrigirPadrao(p: string): string {
  return p.length > 2 && p.startsWith('^') && p.endsWith('$') && !p.endsWith('\\$') ? p.slice(1, -1) : p;
}
