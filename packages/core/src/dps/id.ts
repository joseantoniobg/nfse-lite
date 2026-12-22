/**
 * Id da DPS (45 posições): "DPS" + município de emissão (7) + tipo de
 * inscrição (1 = CPF, 2 = CNPJ) + inscrição (14) + série (5) + número (15).
 */
export function idDps(p: { municipio: string; inscricao: string; serie: string | number; numero: string | number }): string {
  const inscricao = p.inscricao.replace(/\D/g, '');
  if (!/^\d{7}$/.test(p.municipio)) throw new RangeError('município deve ser o código IBGE de 7 dígitos');
  if (inscricao.length !== 11 && inscricao.length !== 14) throw new RangeError('inscrição deve ser um CPF (11) ou CNPJ (14)');
  const serie = String(p.serie);
  const numero = String(p.numero);
  if (!/^\d{1,5}$/.test(serie)) throw new RangeError('série deve ter de 1 a 5 dígitos');
  if (!/^\d{1,15}$/.test(numero)) throw new RangeError('número deve ter de 1 a 15 dígitos');
  return `DPS${p.municipio}${inscricao.length === 11 ? '1' : '2'}${inscricao.padStart(14, '0')}${serie.padStart(5, '0')}${numero.padStart(15, '0')}`;
}
