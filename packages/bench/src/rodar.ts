/**
 * Benchmark: para cada adaptador, cada cenário roda em processo novo, `rodadas`
 * vezes, contra um mock em processo próprio (a memória dele não conta).
 * Grava resultados/<data>-node<versão>.json e imprime a tabela em Markdown.
 *
 *   node src/rodar.ts [--rodadas 10] [--n 1000] [--so nfse-lite,open-nfse]
 *
 * Só com o certificado falso das fixtures: o benchmark roda código de SDKs de
 * terceiros, que não pode ver um certificado real. Os filhos recebem só o PATH.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { resumir, type Resumo } from './estatistica.ts';
import { gerar as gerarGrafico, type Arquivo } from './grafico.ts';

const { values } = parseArgs({
  options: {
    rodadas: { type: 'string', default: '10' },
    n: { type: 'string', default: '1000' },
    so: { type: 'string' },
  },
});
const rodadas = Number(values.rodadas);
const n = Number(values.n);
if (!Number.isInteger(rodadas) || rodadas < 1 || !Number.isInteger(n) || n < 1) throw new RangeError('--rodadas e --n precisam ser inteiros positivos');
const aqui = join(import.meta.dirname, '..');
const raiz = join(aqui, '..', '..');
const fixtures = join(raiz, 'packages', 'core', 'test', 'fixtures', 'generated');
// Sempre o certificado falso das fixtures (pnpm fixtures), igual para todos.
const pfx = join(fixtures, 'moderno-aes256-sha256.pfx');
const senha = (JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8')) as { senha: string }).senha;

const todos = readdirSync(join(aqui, 'adaptadores'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const escolhidos = values.so ? values.so.split(',') : todos;

/** Bytes e pacotes do node_modules do adaptador (o que `npm i` traz). */
function instalado(dir: string): { bytes: number; pacotes: number } {
  let bytes = 0;
  let pacotes = 0;
  const visitar = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (existsSync(join(p, 'package.json')) && /node_modules(\/@[^/]+)?$/.test(d)) pacotes++;
        visitar(p);
      } else if (e.isFile()) bytes += statSync(p).size;
    }
  };
  if (existsSync(join(dir, 'node_modules'))) visitar(join(dir, 'node_modules'));
  return { bytes, pacotes };
}

function filho(nome: string, cenario: string, extra: Record<string, unknown> = {}): Promise<Record<string, number> & { paredeMs: number }> {
  return new Promise((ok, erro) => {
    const t0 = performance.now();
    // Ambiente mínimo: o SDK de terceiro não herda variáveis (tokens, senhas) do shell de quem roda.
    const p = spawn(process.execPath, ['--expose-gc', join(aqui, 'src', 'cenario.mjs'), nome, cenario], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH ?? '' },
    });
    p.stdin.end(JSON.stringify({ pfx, senha, n, ...extra }));
    let saida = '';
    let erros = '';
    p.stdout.on('data', (b) => (saida += b));
    p.stderr.on('data', (b) => (erros += b));
    p.on('exit', (c) => {
      const paredeMs = performance.now() - t0;
      if (c !== 0) return erro(new Error(`${nome}/${cenario} saiu com ${c}:\n${erros.slice(-2000)}`));
      ok({ ...JSON.parse(saida.trim().split('\n').at(-1)!), paredeMs });
    });
  });
}

async function subirMock(): Promise<{ url: string; ca: string; parar: () => void }> {
  const ca = join(mkdtempSync(join(tmpdir(), 'nfse-lite-bench-')), 'ca.pem');
  // Sem conferir a assinatura da DPS: o benchmark mede o cliente, e a referência
  // node:https manda uma assinatura de mentira, do mesmo tamanho (os SDKs, conferidos
  // à parte em 22/12/2026, assinam DPS que o mock aceita).
  const p = spawn(process.execPath, [join(raiz, 'packages', 'mock', 'src', 'cli.ts'), '--porta', '0', '--ca', ca, '--sem-conferir-assinatura'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise<string>((ok, erro) => {
    let s = '';
    p.stdout.on('data', (b) => {
      s += b;
      const m = /em (https:\/\/\S+)/.exec(s);
      if (m && s.includes('CA do servidor')) ok(m[1]!);
    });
    p.once('exit', (c) => erro(new Error(`mock saiu com ${c}`)));
  });
  return { url, ca: readFileSync(ca, 'utf8'), parar: () => p.kill('SIGTERM') };
}

interface Resultado {
  nome: string;
  /** Pasta em adaptadores/. */
  adaptador: string;
  versao: string;
  escopo: unknown;
  instalado: { bytes: number; pacotes: number };
  cenarios: Record<string, Record<string, Resumo>>;
  /**
   * RSS de pico nas emissões menos o da referência node:https (mesmas requisições,
   * sem SDK), em MB e pelas medianas: o que o SDK custa além do piso do Node.
   */
  acimaDoPisoMb?: number;
  erro?: string;
}

const resultados: Resultado[] = [];
for (const nome of escolhidos) {
  const dir = join(aqui, 'adaptadores', nome);
  const mod = (await import(join(dir, 'adaptador.mjs'))) as { nome: string; versao(): Promise<string>; escopo: unknown; cliente?: unknown; cenarios?: string[] };
  const r: Resultado = { nome: mod.nome, adaptador: nome, versao: await mod.versao(), escopo: mod.escopo, instalado: instalado(dir), cenarios: {} };
  resultados.push(r);
  const mock = await subirMock();
  try {
    for (const cenario of mod.cenarios ?? ['partida', 'vazao', ...(mod.cliente ? ['emissoes'] : [])]) {
      const amostras: Record<string, number[]> = {};
      for (let i = 0; i < rodadas; i++) {
        const m = await filho(nome, cenario, cenario === 'emissoes' ? { url: mock.url, ca: mock.ca, base: i * n } : {});
        for (const [k, v] of Object.entries(m)) (amostras[k] ??= []).push(v);
      }
      r.cenarios[cenario] = Object.fromEntries(Object.entries(amostras).map(([k, v]) => [k, resumir(v)]));
      process.stderr.write(`${nome}: ${cenario} ok\n`);
    }
  } catch (e) {
    r.erro = (e as Error).message;
    process.stderr.write(`${nome}: ERRO ${r.erro}\n`);
  } finally {
    mock.parar();
  }
}

const REFERENCIA = 'referencia-node';
const piso = resultados.find((r) => r.adaptador === REFERENCIA)?.cenarios.emissoes?.picoRssMb?.mediana;
for (const r of resultados) {
  const pico = r.cenarios.emissoes?.picoRssMb?.mediana;
  if (piso !== undefined && pico !== undefined && r.adaptador !== REFERENCIA) r.acimaDoPisoMb = pico - piso;
}
// A referência vai por último na tabela.
resultados.sort((a, b) => Number(a.adaptador === REFERENCIA) - Number(b.adaptador === REFERENCIA));

// Data de Brasília no nome do arquivo e nos textos (a rodada da noite não vira "amanhã" em UTC).
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const ambiente = {
  data: new Date().toISOString(),
  dataBrasilia: hoje,
  node: process.version,
  plataforma: `${process.platform}-${process.arch}`,
  cpu: execFileSync(process.execPath, ['-p', "require('node:os').cpus()[0]?.model ?? ''"], { encoding: 'utf8' }).trim(),
  rodadas,
  n,
};
// Só a rodada completa (todos os SDKs, 10+ rodadas, 1.000+ emissões) vai para resultados/; as parciais, para o temporário.
const completa = !values.so && rodadas >= 10 && n >= 1000;
const pasta = completa ? join(aqui, 'resultados') : mkdtempSync(join(tmpdir(), 'nfse-lite-bench-'));
mkdirSync(pasta, { recursive: true });
const arquivo = join(pasta, `${hoje}-node${process.versions.node.split('.')[0]}.json`);
writeFileSync(arquivo, JSON.stringify({ ambiente, resultados }, null, 2) + '\n');
// A rodada completa também atualiza o gráfico do README (o verificar confere se ele está em dia).
if (completa) writeFileSync(join(pasta, 'grafico.svg'), gerarGrafico({ ambiente, resultados } as unknown as Arquivo));

const f = (x: number | undefined, d = 1) => (x === undefined || Number.isNaN(x) ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d }));
const med = (r: Resultado, c: string, k: string) => r.cenarios[c]?.[k]?.mediana;
console.log(`\nNode ${process.version}, ${ambiente.plataforma}, ${ambiente.cpu}; ${rodadas} rodadas, mediana (p95 no JSON).\n`);
const comUnidade = (x: number | undefined, u: string, d = 1) => (x === undefined || Number.isNaN(x) ? '—' : `${f(x, d)} ${u}`);
console.log(`| SDK | Versão | Instalado | Pacotes | Partida (import + certificado + 1ª DPS) | DPS/s (montar + assinar + compactar) | Emissões/s contra o mock | RSS de pico em ${n.toLocaleString('pt-BR')} emissões | RSS acima do piso do Node |`);
console.log('|---|---|---|---|---|---|---|---|---|');
for (const r of resultados) {
  const ref = r.adaptador === REFERENCIA;
  console.log(
    `| ${r.nome} | ${r.versao} | ${ref ? '—' : comUnidade(r.instalado.bytes / 1024 / 1024, 'MB')} | ${ref ? '—' : r.instalado.pacotes} | ${comUnidade(med(r, 'partida', 'totalMs'), 'ms')} | ${f(med(r, 'vazao', 'opsPorSegundo'), 0)} | ${f(med(r, 'emissoes', 'emissoesPorSegundo'), 0)} | ${comUnidade(med(r, 'emissoes', 'picoRssMb'), 'MB')} | ${ref ? '(piso)' : comUnidade(r.acimaDoPisoMb, 'MB')} |` +
      (r.erro ? ' ⚠️' : ''),
  );
}
console.log(`\n${arquivo}`);
// Adaptador quebrado aparece na tabela (⚠️) e falha o processo, para o CI acusar.
if (resultados.some((r) => r.erro)) process.exitCode = 1;
