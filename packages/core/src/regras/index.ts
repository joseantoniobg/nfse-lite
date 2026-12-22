/**
 * Regras da reforma tributária que mudam com o calendário, em dados
 * versionados com a norma de cada versão (docs/regras.md). O SDK não calcula
 * tributos nem dá parecer fiscal: diz o que a norma publicada exige.
 */
import { E0855, OBRIGATORIEDADE_IBSCBS, type Hipotese, type VersaoRegra } from './ibscbs.ts';

export type { Hipotese, VersaoRegra };
export { E0855, OBRIGATORIEDADE_IBSCBS };

/** Regime do prestador, como no `opSimpNac` da DPS: 1 = não optante, 2 = MEI, 3 = ME/EPP do Simples Nacional. */
export type OpcaoSimples = '1' | '2' | '3';

export interface ConsultaIBSCBS {
  /** Data de competência da DPS (`dCompet`, AAAA-MM-DD). */
  competencia: string;
  /** Código de tributação nacional (`cTribNac`), com ou sem pontos: `010101` ou `01.01.01`. */
  cTribNac: string;
  /** `opSimpNac` do prestador. */
  opSimpNac: OpcaoSimples;
  /** Serviço prestado por meio de plataforma digital (LC 214/2025, art. 22). Padrão: `false`. */
  plataformaDigital?: boolean;
  /**
   * Data em que a legislação é lida (AAAA-MM-DD). Padrão: a regra mais recente
   * do pacote. Serve para auditar o que valia quando uma nota antiga foi emitida.
   */
  legislacaoEm?: string;
}

export interface DecisaoIBSCBS {
  /** A norma exige o grupo `IBSCBS` nesta DPS. */
  exigido: boolean;
  /**
   * A SEFIN recusa a DPS sem o grupo (E0855). Pode ser `true` com `exigido`
   * falso: o Anexo I exige o grupo do regime normal desde 01/10/2026 em
   * qualquer serviço, antes das datas do Ato. Na dúvida, mande o grupo quando
   * um dos dois for `true`.
   */
  recusaSemGrupo: boolean;
  /** Desde quando a hipótese exige o grupo (AAAA-MM-DD); ausente se a regra ainda não fixou data. */
  desde?: string;
  /** Hipótese que decidiu. */
  hipotese: Hipotese;
  /** Versão da regra aplicada (norma, publicação, link). */
  regra: VersaoRegra;
  /** Frase pronta para log ou tela. */
  motivo: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

function data(nome: string, v: string): string {
  if (!DATA.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) {
    throw new RangeError(`${nome} deve ser uma data AAAA-MM-DD válida: ${JSON.stringify(v)}`);
  }
  return v;
}

/** `cTribNac` normalizado para 6 dígitos. */
function codigo(c: string): string {
  const d = String(c).replace(/\./g, '');
  if (!/^\d{6}$/.test(d)) throw new RangeError(`cTribNac deve ter 6 dígitos (ex.: 010101 ou 01.01.01): ${JSON.stringify(c)}`);
  const item = Number(d.slice(0, 2));
  if (!((item >= 1 && item <= 40) || item === 99)) throw new RangeError(`cTribNac fora da lista nacional (itens 01 a 40 da LC 116 e 99): ${JSON.stringify(c)}`);
  return d;
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Versão da regra vigente na data (a mais recente publicada até ela). */
export function regraEm(legislacaoEm?: string): VersaoRegra {
  const em = legislacaoEm === undefined ? undefined : data('legislacaoEm', legislacaoEm);
  let escolhida: VersaoRegra | undefined;
  for (const r of OBRIGATORIEDADE_IBSCBS) if (em === undefined || r.publicacao <= em) escolhida = r;
  if (!escolhida) throw new RangeError(`não há regra de obrigatoriedade do IBS/CBS publicada até ${br(em!)}`);
  return escolhida;
}

/**
 * O grupo IBS/CBS é obrigatório nesta DPS? Responde com a hipótese e a norma
 * que decidiram.
 *
 * ```ts
 * exigeIBSCBS({ competencia: '2027-01-15', cTribNac: '990301', opSimpNac: '1' })
 * // { exigido: true, recusaSemGrupo: true, desde: '2027-01-01', hipotese: { id: 'locacao', ... },
 * //   regra: { norma: 'Ato Conjunto RFB/CGIBS nº 7/2026 (altera o nº 4/2026)', ... }, motivo: '...' }
 * ```
 */
export function exigeIBSCBS(c: ConsultaIBSCBS): DecisaoIBSCBS {
  const competencia = data('competencia', c.competencia);
  const cTribNac = codigo(c.cTribNac);
  if (c.opSimpNac !== '1' && c.opSimpNac !== '2' && c.opSimpNac !== '3') {
    throw new RangeError(`opSimpNac deve ser 1, 2 ou 3: ${JSON.stringify(c.opSimpNac)}`);
  }
  const regra = regraEm(c.legislacaoEm);
  const plataformaDigital = c.plataformaDigital === true;
  const hipotese = regra.hipoteses.find(
    (h) =>
      (!h.opSimpNac || h.opSimpNac.includes(c.opSimpNac)) &&
      (h.plataformaDigital === undefined || h.plataformaDigital === plataformaDigital) &&
      (!h.cTribNac || h.cTribNac.some((p) => cTribNac.startsWith(p))),
  );
  // As versões terminam numa hipótese sem condições; o teste da regra garante.
  if (!hipotese) throw new Error(`regra ${regra.id} v${regra.versao} sem hipótese para o caso`);
  const exigido = hipotese.desde !== undefined && competencia >= hipotese.desde;
  const e0855 = competencia >= E0855.desde && (E0855.opSimpNac as readonly string[]).includes(c.opSimpNac);
  const recusaSemGrupo = exigido || e0855;
  const quando = hipotese.desde ? `desde a competência ${br(hipotese.desde)}` : 'sem data definida';
  let motivo = `${exigido ? 'Exigido' : 'Não exigido'}: ${hipotese.descricao} (${quando}; ${regra.norma}, ${hipotese.dispositivo}).`;
  if (e0855 && !exigido) motivo += ` A SEFIN, porém, recusa sem o grupo (E0855: regime normal desde ${br(E0855.desde)}).`;
  return { exigido, recusaSemGrupo, ...(hipotese.desde ? { desde: hipotese.desde } : {}), hipotese, regra, motivo };
}

/** Atalho: lê competência, `cTribNac` e `opSimpNac` de uma `infDPS` (1.01 ou 1.02). */
export function exigeIBSCBSNaDps(
  infDPS: { dCompet: string; prest: { regTrib: { opSimpNac: string } }; serv: { cServ: { cTribNac: string } } },
  opcoes: { plataformaDigital?: boolean; legislacaoEm?: string } = {},
): DecisaoIBSCBS {
  return exigeIBSCBS({
    competencia: infDPS.dCompet,
    cTribNac: infDPS.serv.cServ.cTribNac,
    opSimpNac: infDPS.prest.regTrib.opSimpNac as OpcaoSimples,
    ...opcoes,
  });
}
