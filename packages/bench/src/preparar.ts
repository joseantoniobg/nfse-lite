/**
 * Empacota o core (npm pack, como o usuário recebe) e instala cada adaptador
 * no seu próprio node_modules, com as versões fixadas no package-lock.json
 * dele e sem rodar scripts de instalação.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..', '..');
const core = join(raiz, 'packages', 'core');
const adaptadores = join(import.meta.dirname, '..', 'adaptadores');
const npm = (cwd: string, ...args: string[]) => execFileSync('npm', args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

execFileSync('pnpm', ['--filter', 'nfse-lite', 'build'], { cwd: raiz, stdio: 'inherit' });
const arquivo = npm(core, 'pack', '--silent').trim().split('\n').at(-1)!;
renameSync(join(core, arquivo), join(core, 'nfse-lite.tgz'));

const pedidos = process.argv.slice(2);
for (const nome of readdirSync(adaptadores, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  if (pedidos.length && !pedidos.includes(nome)) continue;
  const dir = join(adaptadores, nome);
  // O nfse-lite vem de um .tgz recém-empacotado: instala sem lockfile. A versão só muda no
  // lançamento, não entre builds, e o npm não reinstalaria um file: "já satisfeito": apaga antes e confere depois.
  const travado = nome !== 'nfse-lite' && existsSync(join(dir, 'package-lock.json'));
  if (nome === 'nfse-lite') rmSync(join(dir, 'node_modules'), { recursive: true, force: true });
  npm(dir, travado ? 'ci' : 'install', '--ignore-scripts', '--no-audit', '--no-fund', ...(nome === 'nfse-lite' ? ['--no-package-lock'] : []));
  if (nome === 'nfse-lite') {
    const esperados = execFileSync('tar', ['tzf', join(core, 'nfse-lite.tgz')], { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.js')).length;
    const instalados = contarJs(join(dir, 'node_modules', 'nfse-lite'));
    if (instalados !== esperados) throw new Error(`nfse-lite instalado não é o empacotado agora (${instalados} .js contra ${esperados})`);
  }
  console.log(`ok  ${nome}`);
}

function contarJs(dir: string): number {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true }))
    if (e.isDirectory()) n += contarJs(join(dir, e.name));
    else if (e.name.endsWith('.js')) n++;
  return n;
}
