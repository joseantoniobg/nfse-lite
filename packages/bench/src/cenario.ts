/**
 * Roda um cenário de um adaptador num processo novo e imprime o resultado em
 * JSON na última linha. Chamado por rodar.ts:
 *
 *   node --expose-gc src/cenario.ts <adaptador> <partida|vazao|emissoes>   (opções em JSON pelo stdin)
 *
 * As opções (com a senha do .pfx) vêm pelo stdin, não pelos argumentos: a linha
 * de comando de um processo é visível para outros usuários da máquina.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import type { Adaptador } from './contrato.ts';

const [nome, cenario] = process.argv.slice(2);
const entrada: Buffer[] = [];
for await (const b of process.stdin) entrada.push(b as Buffer);
const op = JSON.parse(Buffer.concat(entrada).toString('utf8') || '{}') as { pfx: string; senha: string; n?: number; base?: number; aquecimento?: number; url?: string; ca?: string };
const pfx = readFileSync(op.pfx);
const gc = (globalThis as { gc?: () => void }).gc ?? (() => {});
const mb = (b: number) => b / 1024 / 1024;
const picoRss = () => mb(process.resourceUsage().maxRSS * 1024); // maxRSS vem em KB

const t0 = performance.now();
const a = (await import(pathToFileURL(join(import.meta.dirname, '..', 'adaptadores', nome!, 'adaptador.mjs')).href)) as Adaptador;
const tImport = performance.now();
const ctx = await a.carregar(pfx, op.senha);
const tCarregar = performance.now();

let r: Record<string, unknown>;
if (cenario === 'partida') {
  const b64 = await a.dps(ctx, 1);
  const tDps = performance.now();
  // A saída tem que ser uma DPS de verdade: gzip em base64, com o Id da nota 1 e assinada.
  const xml = gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
  const { idDps } = (await import(pathToFileURL(join(import.meta.dirname, '..', 'adaptadores', 'dados.mjs')).href)) as { idDps(n: number): string };
  if (!xml.includes(`Id="${idDps(1)}"`) || !/<(?:\w+:)?SignatureValue>[A-Za-z0-9+/=\s]{100,}</.test(xml))
    throw new Error(`a DPS gerada não tem o Id esperado ou não está assinada: ${xml.slice(0, 300)}`);
  r = { importMs: tImport - t0, carregarMs: tCarregar - tImport, primeiraDpsMs: tDps - tCarregar, totalMs: tDps - t0, rssMb: mb(process.memoryUsage().rss) };
} else if (cenario === 'vazao') {
  const n = op.n ?? 1000;
  for (let i = 0; i < (op.aquecimento ?? 50); i++) await a.dps(ctx, i + 1);
  gc();
  const tempos = new Float64Array(n);
  const inicio = performance.now();
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    await a.dps(ctx, i + 1);
    tempos[i] = performance.now() - t;
  }
  const total = performance.now() - inicio;
  const ord = [...tempos].sort((x, y) => x - y);
  r = { opsPorSegundo: (n / total) * 1000, medianaMs: ord[Math.floor(n / 2)], p95Ms: ord[Math.floor(n * 0.95)], picoRssMb: picoRss() };
} else if (cenario === 'emissoes') {
  const n = op.n ?? 1000;
  if (!a.cliente) throw new Error('o adaptador não tem cliente');
  const c = await a.cliente(ctx, { url: op.url!, ca: op.ca! });
  gc();
  const base = process.memoryUsage();
  const inicio = performance.now();
  let chave = '';
  // Cada rodada usa sua faixa de números: DPS repetida seria E0014 (e recuperação, não emissão).
  for (let i = 0; i < n; i++) chave = await c.emitir((op.base ?? 0) + i + 1);
  const total = performance.now() - inicio;
  const xml = await c.consultar(chave);
  await c.cancelar(chave);
  gc();
  const fim = process.memoryUsage();
  await c.fechar();
  if (!xml.includes(chave)) throw new Error('a consulta não devolveu a nota emitida');
  r = {
    emissoesPorSegundo: (n / total) * 1000,
    picoRssMb: picoRss(),
    rssBaseMb: mb(base.rss),
    heapRetidoMb: mb(fim.heapUsed - base.heapUsed),
  };
} else {
  throw new Error(`cenário desconhecido: ${cenario}`);
}
console.log(JSON.stringify(r));
