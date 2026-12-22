/**
 * Empacota o core (npm pack, como o usuário recebe) e instala cada adaptador
 * no seu próprio node_modules, com as versões fixadas no package-lock.json
 * dele e sem rodar scripts de instalação.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, renameSync } from 'node:fs';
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
  // O nfse-lite vem de um .tgz recém-empacotado: instala sem lockfile.
  const travado = nome !== 'nfse-lite' && existsSync(join(dir, 'package-lock.json'));
  npm(dir, travado ? 'ci' : 'install', '--ignore-scripts', '--no-audit', '--no-fund', ...(nome === 'nfse-lite' ? ['--no-package-lock'] : []));
  console.log(`ok  ${nome}`);
}
