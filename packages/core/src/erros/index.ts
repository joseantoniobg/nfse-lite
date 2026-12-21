/**
 * Catálogo de erros da NFS-e Nacional: o que cada código da SEFIN significa,
 * a regra que o dispara e os campos envolvidos. Gerado das planilhas oficiais
 * dos anexos (ver docs/erros.md). Os dados (~39 KB comprimidos) só são
 * carregados na primeira consulta.
 */
import { brotliDecompressSync } from 'node:zlib';
import type { MensagemSefin } from '../sefin/erros.ts';
import type { CodigoErro } from './generated/codigos.ts';

export type { CodigoErro };

export interface InfoErro {
  codigo: string;
  /** Mensagem oficial (do leiaute pedido no contexto; por padrão, a da 1.02 quando existe nela). */
  mensagem: string;
  /** Mensagem do leiaute 1.01, quando difere. */
  mensagem101?: string;
  /** Regra de negócio que dispara o erro, quando diz mais que a mensagem. */
  regra?: string;
  /** Campos envolvidos, no formato dos erros de validação (ex.: "infDPS.toma.CNPJ"). */
  campos: string[];
  /** Onde a regra se aplica: recepção (certificado, schema), DPS/NFS-e, eventos ou distribuição do ADN. */
  documento: 'recepcao' | 'dps' | 'evento' | 'distribuicao';
  /** Leiautes cujos anexos documentam o código. Vazio: fora dos anexos (Swagger do ADN ou só observado na API real). */
  versoes: ('1.01' | '1.02')[];
  /** O mesmo código com outro significado em outro documento (ex.: DPS e evento). */
  outras?: InfoErro[];
}

type Entrada = [string, string | 0, string | 0, number, InfoErro['documento'], ...string[]];
let catalogo: Promise<Record<string, Entrada[]>> | undefined;

function carregar(): Promise<Record<string, Entrada[]>> {
  catalogo ??= import('./generated/catalogo.ts').then(
    (m) => JSON.parse(brotliDecompressSync(Buffer.from(m.dados, 'base64')).toString('utf8')) as Record<string, Entrada[]>,
  );
  return catalogo;
}

export interface Contexto {
  /** Onde o erro veio: "dps" (emissão), "evento" (registro de evento) ou "recepcao". */
  documento?: InfoErro['documento'];
  /** Leiaute enviado: escolhe a mensagem e a variante dessa versão quando existem. */
  versao?: '1.01' | '1.02';
}

function info(codigo: string, e: Entrada, versao: Contexto['versao']): InfoErro {
  const [m102, m101, regra, v, documento, ...campos] = e;
  const mensagem = versao === '1.01' && m101 ? m101 : m102;
  const r: InfoErro = { codigo, mensagem, campos, documento, versoes: [] };
  if (v & 1) r.versoes.push('1.01');
  if (v & 2) r.versoes.push('1.02');
  if (m101) r.mensagem101 = m101;
  if (regra) r.regra = regra;
  return r;
}

function escolher(codigo: string, variantes: Entrada[], ctx: Contexto): InfoErro {
  const bitVersao = ctx.versao === '1.01' ? 1 : ctx.versao === '1.02' ? 2 : 0;
  // Ordem de preferência: documento e versão; documento; a variante principal.
  const e =
    variantes.find((x) => (!ctx.documento || x[4] === ctx.documento) && (!bitVersao || x[3] & bitVersao)) ??
    variantes.find((x) => !ctx.documento || x[4] === ctx.documento) ??
    variantes[0]!;
  const r = info(codigo, e, ctx.versao);
  const outras = variantes.filter((x) => x !== e).map((x) => info(codigo, x, ctx.versao));
  if (outras.length) r.outras = outras;
  return r;
}

/**
 * O que significa um código da SEFIN (ex.: "E0014"), ou undefined se não for
 * conhecido. Alguns códigos significam coisas diferentes na DPS e nos eventos:
 * informe o contexto para receber a variante certa (as demais vêm em `outras`).
 */
export async function explicarErro(codigo: CodigoErro | (string & {}), contexto: Contexto = {}): Promise<InfoErro | undefined> {
  const c = codigo.trim().toUpperCase();
  const cat = await carregar();
  return Object.hasOwn(cat, c) ? escolher(c, cat[c]!, contexto) : undefined;
}

/** Documento de cada operação dos clientes SEFIN e ADN (ErroSefin.operacao). */
const DOCUMENTO_DA_OPERACAO: Record<string, InfoErro['documento']> = {
  emissão: 'dps',
  'consulta da DPS': 'dps',
  'consulta da NFS-e': 'dps',
  'registro de evento': 'evento',
  'consulta de evento': 'evento',
  distribuição: 'distribuicao',
  'consulta do primeiro NSU': 'distribuicao',
  'consulta de eventos no ADN': 'distribuicao',
};

/**
 * Acrescenta o catálogo a cada mensagem de uma rejeição. Com um `ErroSefin`,
 * o documento vem da operação que falhou (emissão, evento ou distribuição).
 */
export async function explicarErros(
  erro: { erros: readonly MensagemSefin[]; operacao?: string } | readonly MensagemSefin[],
  contexto: Contexto = {},
): Promise<(MensagemSefin & { info?: InfoErro })[]> {
  const lista = 'erros' in erro ? erro.erros : erro;
  const operacao = 'erros' in erro ? erro.operacao : undefined;
  const documento = operacao ? DOCUMENTO_DA_OPERACAO[operacao] : undefined;
  const ctx: Contexto = documento && !contexto.documento ? { ...contexto, documento } : contexto;
  const cat = await carregar();
  return lista.map((m) => {
    const c = m.codigo?.trim().toUpperCase();
    return c && Object.hasOwn(cat, c) ? { ...m, info: escolher(c, cat[c]!, ctx) } : { ...m };
  });
}

/** Quantos códigos o catálogo conhece. */
export async function totalCodigos(): Promise<number> {
  return Object.keys(await carregar()).length;
}
