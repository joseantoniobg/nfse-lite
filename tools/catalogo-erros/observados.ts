// Códigos que a SEFIN devolve, observados na API real, mas ausentes das
// planilhas dos anexos. Cada um com a data e a situação em que apareceu.
export const OBSERVADOS: Record<string, { mensagem: string; regra: string; campos: string[]; observado: string }> = {
  E2400: {
    mensagem: 'Identificador mal formado. O ID da DPS deve conter 42 números.',
    regra: 'Na consulta GET/HEAD /dps/{id}, o id é só os 42 dígitos, sem o prefixo "DPS".',
    campos: [],
    observado: '2026-12-21, produção restrita, GET /dps/DPS... (com o prefixo)',
  },
};
