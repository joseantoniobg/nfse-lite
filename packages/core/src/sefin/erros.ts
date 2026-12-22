import type { CodigoErro } from '../erros/generated/codigos.ts';

/** Mensagem de processamento da SEFIN (erro ou alerta). */
export interface MensagemSefin {
  /** Ex.: "E0014". Pode faltar em respostas fora do padrão. */
  codigo?: string;
  descricao: string;
  complemento?: string;
}

/**
 * A SEFIN respondeu e recusou o pedido (rejeição de regra, schema, assinatura,
 * permissão). Repetir o mesmo pedido dá o mesmo resultado.
 */
export class ErroSefin extends Error {
  override readonly name = 'ErroSefin';
  /** Operação que falhou: "emissão", "registro de evento", "consulta da NFS-e"... */
  readonly operacao: string;
  readonly status: number;
  readonly erros: readonly MensagemSefin[];
  /**
   * Corpo bruto da resposta, para diagnóstico. Pode conter XML de nota ou
   * evento (dados fiscais e pessoais): não registre em log sem filtrar. Para
   * log, use `operacao`, `status` e `erros`.
   */
  readonly resposta: string;
  constructor(operacao: string, status: number, erros: readonly MensagemSefin[], resposta: string) {
    const lista = erros.map((e) => `${e.codigo ? e.codigo + ': ' : ''}${e.descricao}${e.complemento ? ` (${e.complemento})` : ''}`);
    super(`${operacao} recusada pela SEFIN (HTTP ${status}): ${lista.join('; ') || 'sem detalhes'}`);
    this.operacao = operacao;
    this.status = status;
    this.erros = erros;
    this.resposta = resposta;
  }
  /** Se a SEFIN devolveu este código (ex.: "E0014"). Detalhes: `explicarErros(erro)` de `nfse-lite/erros`. */
  tem(codigo: CodigoErro | (string & {})): boolean {
    return this.erros.some((e) => e.codigo === codigo);
  }
}

/**
 * Não houve resposta utilizável: conexão, TLS, prazo, ou HTTP 5xx.
 * Com `enviado`, o pedido pode ter sido processado: consulte antes de repetir
 * (`ClienteSefin.emitir` já faz isso).
 */
export class ErroComunicacao extends Error {
  override readonly name: string = 'ErroComunicacao';
  readonly enviado: boolean;
  constructor(mensagem: string, enviado: boolean, causa?: unknown) {
    super(mensagem, causa === undefined ? undefined : { cause: causa });
    this.enviado = enviado;
  }
}

/**
 * A resposta chegou, mas a assinatura da SEFIN no documento (NFS-e ou evento)
 * não confere: conteúdo alterado no caminho, servidor que não é a SEFIN ou
 * certificado fora da cadeia confiável. Não é recusa da SEFIN: na emissão e no
 * registro de evento (`enviado`), o pedido pode ter sido processado; consulte
 * antes de repetir. Se a SEFIN trocou de AC, informe-a em
 * `assinatura.intermediarias` (ou atualize o SDK).
 */
export class ErroAssinatura extends ErroComunicacao {
  override readonly name: string = 'ErroAssinatura';
  readonly operacao: string;
  /** O que não conferiu, em pt-BR. */
  readonly motivo: string;
  constructor(operacao: string, motivo: string, enviado: boolean, causa?: unknown) {
    super(
      `${operacao}: a assinatura da SEFIN no documento devolvido não confere (${motivo})` +
        (enviado ? '; o pedido pode ter sido processado: consulte antes de repetir' : ''),
      enviado,
      causa,
    );
    this.operacao = operacao;
    this.motivo = motivo;
  }
}

/** Lê um campo ignorando caixa: a SEFIN mistura "Codigo"/"codigo" e "idDps"/"idDPS". */
export function campo(obj: Record<string, unknown> | null | undefined, nome: string): unknown {
  if (!obj) return undefined;
  if (nome in obj) return obj[nome];
  const alvo = nome.toLowerCase();
  for (const k of Object.keys(obj)) if (k.toLowerCase() === alvo) return obj[k];
  return undefined;
}

export function texto(obj: Record<string, unknown> | null | undefined, nome: string): string | undefined {
  const v = campo(obj, nome);
  return typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : undefined;
}

export function mensagens(valor: unknown): MensagemSefin[] {
  const lista = Array.isArray(valor) ? valor : valor ? [valor] : [];
  return lista
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
    .map((m) => {
      const r: MensagemSefin = { descricao: texto(m, 'descricao') ?? texto(m, 'mensagem') ?? JSON.stringify(m) };
      const codigo = texto(m, 'codigo');
      const complemento = texto(m, 'complemento');
      if (codigo) r.codigo = codigo;
      if (complemento) r.complemento = complemento;
      return r;
    });
}
