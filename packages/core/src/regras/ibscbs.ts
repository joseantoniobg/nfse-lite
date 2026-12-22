/**
 * Obrigatoriedade do grupo IBS/CBS na NFS-e por hipótese e regime: Ato
 * Conjunto RFB/CGIBS nº 4/2026, art. 1º, III e § 1º, com a redação do nº
 * 7/2026. Códigos 99.xx: NT SE/CGNFS-e nº 007 e Anexo I 1.02. Fontes e
 * conferência em docs/regras.md.
 */

export interface Hipotese {
  /** Identificador estável (para log e teste). */
  id: string;
  /** Dispositivo da norma: "art. 1º, III, d". */
  dispositivo: string;
  descricao: string;
  /** A partir de que competência o grupo é exigido (AAAA-MM-DD). */
  desde?: string;
  /** Só para estes `opSimpNac`. Ausente: qualquer regime. */
  opSimpNac?: readonly ('1' | '2' | '3')[];
  /** Só quando a consulta informa plataforma digital (true) ou não (false). */
  plataformaDigital?: boolean;
  /** Prefixos do cTribNac (6 dígitos sem pontos). Ausente: qualquer código. */
  cTribNac?: readonly string[];
}

export interface VersaoRegra {
  id: 'ibscbs.obrigatoriedade';
  versao: number;
  norma: string;
  /** Data de publicação da norma (AAAA-MM-DD): a partir dela esta versão vale. */
  publicacao: string;
  link: string;
  /** Avaliadas em ordem; a primeira que casa decide. Todo regime e todo item 01 a 40 ou 99 casa com alguma. */
  hipoteses: readonly Hipotese[];
}

// Itens 01 a 40 da lista anexa à LC 116 (o cTribNac começa pelo item).
const LC116 = Array.from({ length: 40 }, (_, i) => String(i + 1).padStart(2, '0'));
const SIMPLES = ['2', '3'] as const; // MEI e ME/EPP: o Ato fala em "optantes pelo Simples Nacional"
const NORMAL = ['1'] as const;

const A = 'fornecimento de serviço por plataforma digital (LC 214/2025, art. 22)';
const B = 'serviço dos subitens 1.03, 1.05 ou 1.09 da LC 116 (processamento e hospedagem, licenciamento de software, streaming)';
const C = 'serviço do subitem 16.01 da LC 116 (transporte coletivo municipal)';
const D = 'serviço da lista da LC 116 fora das alíneas "a" a "c"';
const E = 'bens imateriais fora da LC 116 (cTribNac 99.02)';
const F = 'condomínio edilício (cTribNac 99.05)';
const G = 'locação de bens móveis ou locação, cessão onerosa e arrendamento de imóveis (cTribNac 99.03 e 99.04)';
const H = 'demais fornecimentos fora das alíneas "a" a "g" (cTribNac 99.01 e outros 99)';

// Alínea, id, descrição, cTribNac (ausente: pela flag plataformaDigital). Ordem de avaliação.
const ALINEAS: [string, string, string, (readonly string[])?][] = [
  ['a', 'plataforma-digital', A],
  ['b', 'lc116-1.03-1.05-1.09', B, ['0103', '0105', '0109']],
  ['c', 'lc116-16.01', C, ['1601']],
  ['e', 'bens-imateriais', E, ['9902']],
  ['f', 'condominio', F, ['9905']],
  ['g', 'locacao', G, ['9903', '9904']],
  ['h', 'demais-servicos', H, ['99']],
  ['d', 'lc116-geral', D, LC116],
];

/** Hipóteses do inciso III para um regime, com a data de cada alínea. */
const hipoteses = (opSimpNac: readonly ('1' | '2' | '3')[], datas: Record<string, string>, paragrafo?: (desde: string) => string): Hipotese[] =>
  ALINEAS.map(([alinea, id, descricao, cTribNac]) => {
    const desde = datas[alinea]!;
    const inciso = `art. 1º, III, ${alinea}`;
    return {
      id,
      dispositivo: paragrafo ? `art. 1º, § 1º${paragrafo(desde)} (${inciso})` : inciso,
      descricao,
      desde,
      opSimpNac,
      ...(cTribNac ? { cTribNac } : { plataformaDigital: true }),
    };
  });
const todas = (abc: string, d: string, efgh: string) => ({ a: abc, b: abc, c: abc, d, e: efgh, f: efgh, g: efgh, h: efgh });

export const OBRIGATORIEDADE_IBSCBS: readonly VersaoRegra[] = [
  {
    id: 'ibscbs.obrigatoriedade',
    versao: 1,
    norma: 'Ato Conjunto RFB/CGIBS nº 4/2026',
    publicacao: '2026-07-31',
    link: 'https://www.cgibs.gov.br/upload/arquivos/202607/31091735-20260730-16h30-ato-conjunto-rfb-cgibs-na-c2-ba-4-260731-090909.pdf',
    // § 1º (redação original): Simples em 01/01/2027 em tudo.
    hipoteses: [...hipoteses(SIMPLES, todas('2027-01-01', '2027-01-01', '2027-01-01'), () => ''), ...hipoteses(NORMAL, todas('2026-12-01', '2026-10-01', '2026-12-01'))],
  },
  {
    id: 'ibscbs.obrigatoriedade',
    versao: 2,
    norma: 'Ato Conjunto RFB/CGIBS nº 7/2026 (altera o nº 4/2026)',
    publicacao: '2026-11-13',
    link: 'https://www.cgibs.gov.br/upload/arquivos/202611/13061456-ato-conjunto-7-rfb-cgibs-alteracao-ato-4.pdf',
    // § 1º: Simples em 01/01/2027 nas alíneas d a h (I) e 01/03/2027 nas demais (II).
    hipoteses: [
      ...hipoteses(SIMPLES, todas('2027-03-01', '2027-01-01', '2027-01-01'), (d) => (d === '2027-03-01' ? ', II' : ', I')),
      ...hipoteses(NORMAL, todas('2027-03-01', '2026-10-01', '2027-01-01')),
    ],
  },
];

/**
 * Rejeição E0855 do Anexo I 1.02: grupo obrigatório desde a competência
 * 01/10/2026, sem exceção no texto. A produção restrita autorizou ME/EPP sem o
 * grupo em 22/12/2026; para o regime normal vale o texto (docs/regras.md).
 */
export const E0855 = { codigo: 'E0855', desde: '2026-10-01', opSimpNac: NORMAL } as const;
