/**
 * `nfse-lite/montar`. Montador de DPS de alto nível: dados de negócio -> `infDPS` 1.02 tipada,
 * com os campos derivados (Id, data de emissão em Brasília, competência,
 * ambiente) e as regras que a SEFIN confere fora do XSD e que dá para conferir
 * antes de enviar. O resultado é um objeto comum: dá para ajustar qualquer
 * campo antes de `gerarDps('1.02', infDPS, ...)`, que valida contra o leiaute e
 * assina.
 */
import type * as V102 from '../schema/generated/v1_02.types.ts';
import { ErroValidacao, type ErroLeiaute } from '../schema/serialize.ts';
import { exigeIBSCBS } from '../regras/index.ts';
import { idDps } from './id.ts';

export interface EnderecoNacional {
  /** Código IBGE do município (7 dígitos). */
  municipio: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string | undefined;
  bairro: string;
}

export interface EnderecoExterior {
  /** Código ISO do país (2 letras). */
  pais: string;
  codigoPostal: string;
  cidade: string;
  /** Estado, província ou região. */
  estado: string;
  logradouro: string;
  numero: string;
  complemento?: string | undefined;
  bairro: string;
}

interface PessoaBase {
  nome?: string | undefined;
  /** Inscrição municipal. */
  im?: string | undefined;
  fone?: string | undefined;
  email?: string | undefined;
}

/**
 * Tomador: exatamente um entre `cnpj`, `cpf`, `nif` (estrangeiro) e `semNif`
 * (motivo: 1 = dispensado, 2 = não exigido; a SEFIN recusa o 0, E0226). O
 * estrangeiro exige endereço no exterior (E0242).
 */
export type Tomador = PessoaBase &
  (
    | { cnpj: string; cpf?: never; nif?: never; semNif?: never; endereco?: EnderecoNacional | undefined }
    | { cpf: string; cnpj?: never; nif?: never; semNif?: never; endereco?: EnderecoNacional | undefined }
    | { nif: string; cnpj?: never; cpf?: never; semNif?: never; endereco: EnderecoExterior }
    | { semNif: '1' | '2'; cnpj?: never; cpf?: never; nif?: never; endereco: EnderecoExterior }
  );

export interface Prestador {
  /** CNPJ ou CPF (com ou sem máscara). */
  cnpj?: string | undefined;
  cpf?: string | undefined;
  im?: string | undefined;
  /** Município emissor (código IBGE): onde o prestador está cadastrado. */
  municipio: string;
  fone?: string | undefined;
  email?: string | undefined;
  /** 1 = não optante, 2 = MEI, 3 = ME/EPP do Simples Nacional. */
  opSimpNac: V102.TSOpSimpNac;
  /** Só para ME/EPP (`opSimpNac` 3). Padrão: 1 (tributos federais e municipal pelo Simples). */
  regApTribSN?: V102.TSRegimeApuracaoSimpNac | undefined;
  /** Regime especial de tributação do ISSQN. Padrão: 0 (nenhum). */
  regEspTrib?: V102.TSRegEspTrib | undefined;
}

export interface Servico {
  /** Código de tributação nacional, com ou sem pontos (`01.01.01` ou `010101`). */
  cTribNac: string;
  cTribMun?: string | undefined;
  /** Código NBS, com ou sem pontos. Obrigatório quando há grupo IBS/CBS (E0322). */
  cNBS?: string | undefined;
  descricao: string;
  /** Município onde o serviço foi prestado (IBGE). Padrão: o do prestador. */
  municipioPrestacao?: string | undefined;
  /** País onde o serviço foi prestado (ISO), no lugar do município. */
  paisPrestacao?: string | undefined;
  comExt?: V102.TCComExterior | undefined;
  infoCompl?: V102.TCInfoCompl | undefined;
}

/** Valor em reais: string com até 2 casas (`'1500.00'`) ou number. */
export type Valor = string | number;

export interface Valores {
  servico: Valor;
  descontoIncondicionado?: Valor | undefined;
  descontoCondicionado?: Valor | undefined;
  issqn?: {
    /** 1 = tributável (padrão), 2 = imunidade, 3 = exportação, 4 = não incidência. */
    tributacao?: V102.TSTribISSQN | undefined;
    /** 1 = não retido (padrão), 2 = retido pelo tomador, 3 = retido pelo intermediário. */
    retencao?: V102.TSTipoRetISSQN | undefined;
    /** Alíquota (%). Só quando o município de incidência não é conveniado: senão a SEFIN usa a parametrizada. */
    aliquota?: Valor | undefined;
    /** Exportação (`tributacao` 3): país onde o resultado se verifica (ISO). */
    paisResultado?: string | undefined;
    tpImunidade?: V102.TSTipoImunidadeISSQN | undefined;
  } | undefined;
  tributosFederais?: V102.TCTribFederal | undefined;
  /** Totais aproximados dos tributos. Padrão: `{ indTotTrib: '0' }` (não informados). */
  totalTributos?: V102.TCTribTotal | undefined;
}

/** Grupo IBS/CBS resumido (o caso comum) ou o grupo completo do leiaute. */
export type IbsCbs = { cst: string; cClassTrib: string; cIndOp?: string | undefined } | V102.TCRTCInfoIBSCBS;

export interface DadosDps {
  ambiente: 'producao' | 'producaoRestrita';
  prestador: Prestador;
  tomador?: Tomador | undefined;
  /** Intermediário do serviço. Obrigatório, com CNPJ/CPF e endereço nacional, quando o ISSQN é retido por ele. */
  intermediario?: Tomador | undefined;
  serie: string | number;
  numero: string | number;
  servico: Servico;
  valores: Valores;
  ibscbs?: IbsCbs | undefined;
  /** Competência (AAAA-MM-DD). Padrão: a data da emissão em Brasília. */
  competencia?: string | undefined;
  /**
   * Data e hora da emissão. Padrão: agora menos 30 s, porque a SEFIN recusa
   * `dhEmi` posterior ao horário dela.
   */
  emissao?: Date | undefined;
  /** Fornecimento por plataforma digital (LC 214/2025, art. 22), para a regra do IBS/CBS. */
  plataformaDigital?: boolean | undefined;
  /** Padrão: `nfse-lite`. */
  versaoAplicativo?: string | undefined;
}

const digitos = (v: string) => v.replace(/\D/g, '');

/** dhEmi no fuso de Brasília (UTC-3, sem horário de verão desde 2019). */
function dataHoraBrasilia(d: Date): string {
  if (Number.isNaN(d.getTime())) throw new RangeError('emissao deve ser uma data válida');
  return new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + '-03:00';
}

/**
 * Valor em reais com exatamente 2 casas, como pedem os tipos decimais do
 * leiaute (`1500` e `'1500.5'` viram `1500.00` e `1500.50`). Não arredonda: mais
 * de 2 casas é erro. O limite de dígitos de cada campo fica para o leiaute.
 */
function decimal(campo: string, v: Valor, erros: ErroLeiaute[]): string {
  const texto = typeof v === 'number' ? (Number.isFinite(v) ? v.toFixed(2) : '') : v.trim();
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
  // Sem o valor nas mensagens: o erro costuma ir para log.
  if (typeof v === 'number' && Number.isFinite(v) && Math.abs(Number(texto) - v) > 1e-9) {
    erros.push({ caminho: campo, regra: 'tipo', mensagem: 'valor com mais de 2 casas decimais' });
  } else if (!m) {
    erros.push({ caminho: campo, regra: 'tipo', mensagem: 'valor em reais inválido: use um número não negativo com até 2 casas (por exemplo, 1500.00)' });
  } else {
    return `${m[1]!.replace(/^0+(?=\d)/, '')}.${(m[2] ?? '').padEnd(2, '0')}`;
  }
  return texto;
}

function endereco(e: EnderecoNacional | EnderecoExterior): V102.TCEndereco {
  const comum = { xLgr: e.logradouro, nro: e.numero, xCpl: e.complemento, xBairro: e.bairro };
  return 'pais' in e
    ? { endExt: { cPais: e.pais, cEndPost: e.codigoPostal, xCidade: e.cidade, xEstProvReg: e.estado }, ...comum }
    : { endNac: { cMun: e.municipio, CEP: digitos(e.cep) }, ...comum };
}

function tomador(t: Tomador): V102.TCInfoPessoa {
  const comum = {
    IM: t.im,
    xNome: t.nome,
    end: t.endereco ? endereco(t.endereco) : undefined,
    fone: t.fone === undefined ? undefined : digitos(t.fone),
    email: t.email,
  };
  if (t.cnpj !== undefined) return { CNPJ: digitos(t.cnpj), ...comum };
  if (t.cpf !== undefined) return { CPF: digitos(t.cpf), ...comum };
  if (t.nif !== undefined) return { NIF: t.nif, ...comum };
  return { cNaoNIF: t.semNif, ...comum };
}

function ibscbs(g: IbsCbs): V102.TCRTCInfoIBSCBS {
  if ('valores' in g) return g;
  return { cIndOp: g.cIndOp, valores: { trib: { CST: g.cst, cClassTrib: g.cClassTrib } } };
}

/**
 * Monta a `infDPS` 1.02. Lança `ErroValidacao` com todos os problemas que
 * achar (regras da SEFIN conferíveis sem consulta: regime do Simples, grupo
 * IBS/CBS obrigatório, valores); o leiaute em si é validado depois, no
 * `gerarDps`.
 *
 * ```ts
 * const infDPS = montarDps({
 *   ambiente: 'producaoRestrita',
 *   prestador: { cnpj: '12.345.678/0001-95', municipio: '3550308', opSimpNac: '1' },
 *   tomador: { cnpj: '...', nome: 'Cliente Ltda' },
 *   serie: 900, numero: 1,
 *   servico: { cTribNac: '01.01.01', cNBS: '1.1502.20.00', descricao: 'Desenvolvimento de software' },
 *   valores: { servico: '1500.00' },
 *   ibscbs: { cst: '000', cClassTrib: '000001', cIndOp: '100301' },
 * });
 * const xml = await gerarDps('1.02', infDPS, { certificado }); // de nfse-lite/dps
 * ```
 */
export function montarDps(d: DadosDps): V102.TCInfDPS {
  const erros: ErroLeiaute[] = [];
  const p = d.prestador;
  const inscricao = digitos(p.cnpj ?? p.cpf ?? '');
  if ((p.cnpj === undefined) === (p.cpf === undefined)) {
    erros.push({ caminho: 'infDPS.prest', regra: 'escolha', mensagem: 'informe o cnpj ou o cpf do prestador (um dos dois)' });
  }

  // Regime: regApTribSN só para ME/EPP e obrigatório para ela (E0162, E0166); MEI sem regime especial (E0174).
  const regApTribSN = p.opSimpNac === '3' ? (p.regApTribSN ?? '1') : p.regApTribSN;
  if (p.opSimpNac !== '3' && p.regApTribSN !== undefined) {
    erros.push({ caminho: 'infDPS.prest.regTrib.regApTribSN', regra: 'obrigatorio', mensagem: 'só se informa para ME/EPP do Simples (opSimpNac 3) (E0162)' });
  }
  const regEspTrib = p.regEspTrib ?? '0';
  if (p.opSimpNac === '2' && regEspTrib !== '0') {
    erros.push({ caminho: 'infDPS.prest.regTrib.regEspTrib', regra: 'enumeracao', mensagem: 'o MEI não tem regime especial de tributação: use 0 (E0174)' });
  }

  const t = d.tomador;
  const docTomador = t ? digitos(t.cnpj ?? t.cpf ?? '') : '';
  if (docTomador && docTomador === inscricao) {
    erros.push({ caminho: 'infDPS.toma', regra: 'escolha', mensagem: 'o tomador não pode ser o próprio prestador (E0202)' });
  }
  if (t && (t.nif !== undefined || t.semNif !== undefined)) {
    // Conferido também em runtime, para quem chama de JavaScript.
    if (!t.endereco || !('pais' in t.endereco)) {
      erros.push({ caminho: 'infDPS.toma.end.endExt', regra: 'obrigatorio', mensagem: 'o tomador com NIF ou sem NIF exige o endereço no exterior (E0242)' });
    }
    if (t.nif === undefined && (t.semNif as string) !== '1' && (t.semNif as string) !== '2') {
      erros.push({ caminho: 'infDPS.toma.cNaoNIF', regra: 'enumeracao', mensagem: 'motivo de NIF não informado: use 1 (dispensado) ou 2 (não exigido); a SEFIN recusa o 0 (E0226)' });
    }
  }

  const emissao = d.emissao ?? new Date(Date.now() - 30_000);
  const dhEmi = dataHoraBrasilia(emissao);
  if (emissao.getTime() > Date.now()) {
    erros.push({ caminho: 'infDPS.dhEmi', regra: 'tipo', mensagem: 'a data de emissão não pode estar no futuro: a SEFIN recusa (E0008)' });
  }
  const dCompet = d.competencia ?? dhEmi.slice(0, 10);
  // Formato inválido é apontado pela regra do IBS/CBS, mais abaixo.
  if (/^\d{4}-\d{2}-\d{2}$/.test(dCompet) && dCompet > dhEmi.slice(0, 10)) {
    erros.push({ caminho: 'infDPS.dCompet', regra: 'tipo', mensagem: 'a competência não pode ser posterior à data de emissão' });
  }

  const v = d.valores;
  const issqn = v.issqn ?? {};
  const tribISSQN = issqn.tributacao ?? '1';
  if (tribISSQN === '3' && !issqn.paisResultado) {
    erros.push({ caminho: 'infDPS.valores.trib.tribMun.cPaisResult', regra: 'obrigatorio', mensagem: 'na exportação (tributacao 3), informe o país onde o resultado se verifica' });
  }
  const retencao = issqn.retencao ?? '1';
  if (retencao !== '1') {
    if (tribISSQN !== '1') {
      erros.push({ caminho: 'infDPS.valores.trib.tribMun.tpRetISSQN', regra: 'enumeracao', mensagem: 'não há retenção do ISSQN na imunidade, na exportação nem na não incidência (E0580)' });
    }
    if (p.opSimpNac === '2') {
      erros.push({ caminho: 'infDPS.valores.trib.tribMun.tpRetISSQN', regra: 'enumeracao', mensagem: 'não há retenção do ISSQN quando o prestador é MEI (E0583)' });
    }
  }
  if (retencao === '2' && (!docTomador || !t?.endereco || 'pais' in t.endereco)) {
    erros.push({ caminho: 'infDPS.toma', regra: 'obrigatorio', mensagem: 'com o ISSQN retido pelo tomador, ele precisa de CNPJ ou CPF e endereço nacional (E0241)' });
  }
  const i = d.intermediario;
  if (retencao === '3' && (!i || (i.cnpj ?? i.cpf) === undefined || !i.endereco || 'pais' in i.endereco)) {
    erros.push({ caminho: 'infDPS.interm', regra: 'obrigatorio', mensagem: 'com o ISSQN retido pelo intermediário, informe-o com CNPJ ou CPF e endereço nacional (E0264, E0293)' });
  }
  const vServ = decimal('infDPS.valores.vServPrest.vServ', v.servico, erros);
  const vDescIncond = v.descontoIncondicionado === undefined ? undefined : decimal('infDPS.valores.vDescCondIncond.vDescIncond', v.descontoIncondicionado, erros);
  const vDescCond = v.descontoCondicionado === undefined ? undefined : decimal('infDPS.valores.vDescCondIncond.vDescCond', v.descontoCondicionado, erros);
  const pAliq = issqn.aliquota === undefined ? undefined : decimal('infDPS.valores.trib.tribMun.pAliq', issqn.aliquota, erros);

  const s = d.servico;
  const cTribNac = digitos(s.cTribNac);
  const grupo = d.ibscbs ? ibscbs(d.ibscbs) : undefined;
  // Sempre consulta a regra: ela também confere competência, cTribNac e opSimpNac.
  try {
    const r = exigeIBSCBS({ competencia: dCompet, cTribNac, opSimpNac: p.opSimpNac, plataformaDigital: d.plataformaDigital === true });
    if (!grupo && r.recusaSemGrupo) erros.push({ caminho: 'infDPS.IBSCBS', regra: 'obrigatorio', mensagem: `informe o grupo IBS/CBS. ${r.motivo}` });
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    // A mensagem das regras termina com o valor recebido: corta, para não ir para log.
    const msg = e.message.includes(': ') ? e.message.slice(0, e.message.lastIndexOf(': ')) : e.message;
    const caminho = msg.startsWith('competencia')
      ? 'infDPS.dCompet'
      : msg.startsWith('cTribNac')
        ? 'infDPS.serv.cServ.cTribNac'
        : msg.startsWith('opSimpNac')
          ? 'infDPS.prest.regTrib.opSimpNac'
          : 'infDPS';
    erros.push({ caminho, regra: 'tipo', mensagem: msg });
  }
  if (grupo && !s.cNBS) {
    erros.push({ caminho: 'infDPS.serv.cServ.cNBS', regra: 'obrigatorio', mensagem: 'informe o código NBS quando houver grupo IBS/CBS (E0322)' });
  }

  let Id = '';
  try {
    Id = idDps({ municipio: p.municipio, inscricao, serie: d.serie, numero: d.numero });
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    erros.push({ caminho: 'infDPS.Id', regra: 'tipo', mensagem: e.message });
  }
  if (erros.length) throw new ErroValidacao(erros);

  const prest = {
    IM: p.im,
    fone: p.fone === undefined ? undefined : digitos(p.fone),
    email: p.email,
    regTrib: { opSimpNac: p.opSimpNac, regApTribSN, regEspTrib },
  };
  return {
    Id,
    tpAmb: d.ambiente === 'producao' ? '1' : '2',
    dhEmi,
    verAplic: d.versaoAplicativo ?? 'nfse-lite',
    serie: String(d.serie),
    nDPS: String(d.numero),
    dCompet,
    tpEmit: '1',
    finNFSe: '0',
    cLocEmi: p.municipio,
    prest: p.cnpj !== undefined ? { CNPJ: inscricao, ...prest } : { CPF: inscricao, ...prest },
    toma: t ? tomador(t) : undefined,
    interm: i ? tomador(i) : undefined,
    indDest: '0',
    serv: {
      locPrest: s.paisPrestacao ? { cPaisPrestacao: s.paisPrestacao } : { cLocPrestacao: s.municipioPrestacao ?? p.municipio },
      cServ: { cTribNac, cTribMun: s.cTribMun, cNBS: s.cNBS === undefined ? undefined : digitos(s.cNBS), xDescServ: s.descricao },
      comExt: s.comExt,
      infoCompl: s.infoCompl,
    },
    valores: {
      vServPrest: { vServ },
      vDescCondIncond: vDescIncond || vDescCond ? { vDescIncond, vDescCond } : undefined,
      trib: {
        tribMun: {
          tribISSQN,
          cPaisResult: issqn.paisResultado,
          tpImunidade: issqn.tpImunidade,
          tpRetISSQN: retencao,
          pAliq,
        },
        tribFed: v.tributosFederais,
        totTrib: v.totalTributos ?? { indTotTrib: '0' },
      },
    },
    IBSCBS: grupo,
  };
}
