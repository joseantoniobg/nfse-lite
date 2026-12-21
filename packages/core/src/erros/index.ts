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
  /** Mensagem oficial (do leiaute 1.02 quando existe nele). */
  mensagem: string;
  /** Mensagem do leiaute 1.01, quando difere. */
  mensagem101?: string;
  /** Regra de negócio que dispara o erro, quando diz mais que a mensagem. */
  regra?: string;
  /** Campos envolvidos, no formato dos erros de validação (ex.: "infDPS.toma.CNPJ"). */
  campos: string[];
  /** Onde a regra se aplica: recepção (certificado, schema), DPS/NFS-e ou eventos. */
  documento: 'recepcao' | 'dps' | 'evento';
  /** Leiautes cujos anexos documentam o código. Vazio: só observado na API real. */
  versoes: ('1.01' | '1.02')[];
}

type Entrada = [string, string | 0, string | 0, number, InfoErro['documento'], ...string[]];
let catalogo: Promise<Record<string, Entrada>> | undefined;

function carregar(): Promise<Record<string, Entrada>> {
  catalogo ??= import('./generated/catalogo.ts').then(
    (m) => JSON.parse(brotliDecompressSync(Buffer.from(m.dados, 'base64')).toString('utf8')) as Record<string, Entrada>,
  );
  return catalogo;
}

function info(codigo: string, e: Entrada): InfoErro {
  const [mensagem, m101, regra, v, documento, ...campos] = e;
  const r: InfoErro = { codigo, mensagem, campos, documento, versoes: [] };
  if (v & 1) r.versoes.push('1.01');
  if (v & 2) r.versoes.push('1.02');
  if (m101) r.mensagem101 = m101;
  if (regra) r.regra = regra;
  return r;
}

/** O que significa um código da SEFIN (ex.: "E0014"), ou undefined se não for conhecido. */
export async function explicarErro(codigo: CodigoErro | (string & {})): Promise<InfoErro | undefined> {
  const c = codigo.trim().toUpperCase();
  const cat = await carregar();
  return Object.hasOwn(cat, c) ? info(c, cat[c]!) : undefined;
}

/**
 * Acrescenta o catálogo a cada mensagem de uma rejeição (`ErroSefin.erros`
 * ou a lista de alertas de uma emissão).
 */
export async function explicarErros(
  erro: { erros: readonly MensagemSefin[] } | readonly MensagemSefin[],
): Promise<(MensagemSefin & { info?: InfoErro })[]> {
  const lista = 'erros' in erro ? erro.erros : erro;
  const cat = await carregar();
  return lista.map((m) => {
    const c = m.codigo?.trim().toUpperCase();
    return c && Object.hasOwn(cat, c) ? { ...m, info: info(c, cat[c]!) } : { ...m };
  });
}

/** Quantos códigos o catálogo conhece. */
export async function totalCodigos(): Promise<number> {
  return Object.keys(await carregar()).length;
}
