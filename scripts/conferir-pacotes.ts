/**
 * Confere os pacotes como o npm os entrega: roda o `npm pack` de verdade (com
 * o prepack e o postpack), abre o tarball e verifica
 *   - que só vão dist/, README.md, LICENSE e package.json (nada de src, teste, fixture);
 *   - que o README não tem link relativo (no npm ele quebraria);
 *   - que cada subpath do `exports` importa a partir do tarball e tem o .d.ts;
 *   - que cada executável do `bin` está no tarball e tem a linha `#!`, e que o do
 *     pacote só de linha de comando roda a partir do tarball;
 *   - que o postpack devolveu a pasta ao estado do repositório.
 *
 *   node scripts/conferir-pacotes.ts
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const raiz = join(import.meta.dirname, '..');
const PACOTES = ['packages/core', 'packages/mock', 'packages/mcp'];
const problemas: string[] = [];
const tmp = mkdtempSync(join(tmpdir(), 'nfse-lite-pacotes-'));
const git = (...a: string[]) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8' });
const antes = git('status', '--porcelain', '--', ...PACOTES);

try {
  for (const pasta of PACOTES) {
    const dir = join(raiz, pasta);
    const saida = execFileSync('npm', ['pack', '--pack-destination', tmp], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const tgz = join(tmp, saida.trim().split('\n').at(-1)!);
    const x = join(tmp, pasta.replace('/', '-'));
    execFileSync('mkdir', ['-p', x]);
    execFileSync('tar', ['-xzf', tgz, '-C', x]);
    const pkgDir = join(x, 'package');
    const arquivos = (readdirSync(pkgDir, { recursive: true }) as string[]).filter((f) => statSync(join(pkgDir, f)).isFile());
    const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')) as {
      name: string;
      version: string;
      exports?: Record<string, { types: string; default: string }>;
      bin?: Record<string, string>;
    };
    // Pacote só de linha de comando (o servidor MCP) não tem `exports`.
    const subpaths = Object.entries(pkg.exports ?? {});
    const binarios = Object.entries(pkg.bin ?? {});
    if (!subpaths.length && !binarios.length) problemas.push(`${pkg.name}: sem exports e sem bin`);

    for (const f of arquivos) {
      const ok = ['package.json', 'README.md', 'LICENSE'].includes(f) || (f.startsWith('dist/') && /\.(js|d\.ts)$/.test(f));
      if (!ok) problemas.push(`${pkg.name}: arquivo inesperado no pacote: ${f}`);
    }
    for (const obrigatorio of ['README.md', 'LICENSE']) if (!arquivos.includes(obrigatorio)) problemas.push(`${pkg.name}: falta ${obrigatorio}`);
    const readme = existsSync(join(pkgDir, 'README.md')) ? readFileSync(join(pkgDir, 'README.md'), 'utf8') : '';
    for (const m of readme.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (!/^(https?:|mailto:|#)/.test(m[1]!)) problemas.push(`${pkg.name}: link relativo no README: ${m[1]}`);
    }
    for (const f of arquivos.filter((a) => a.endsWith('.js'))) {
      if (/from\s+['"][^'"]+\.ts['"]|import\(\s*['"][^'"]+\.ts['"]/.test(readFileSync(join(pkgDir, f), 'utf8'))) problemas.push(`${pkg.name}: ${f} importa .ts`);
    }
    for (const [sub, alvo] of subpaths) {
      if (!arquivos.includes(alvo.types.replace(/^\.\//, ''))) problemas.push(`${pkg.name}${sub.slice(1)}: falta ${alvo.types}`);
      try {
        const mod = await import(pathToFileURL(join(pkgDir, alvo.default)).href);
        if (!Object.keys(mod).length) problemas.push(`${pkg.name}${sub.slice(1)}: módulo sem exports`);
      } catch (e) {
        problemas.push(`${pkg.name}${sub.slice(1)}: não importa (${(e as Error).message})`);
      }
    }
    for (const [nome, alvo] of binarios) {
      const caminho = alvo.replace(/^\.\//, '');
      if (!arquivos.includes(caminho)) {
        problemas.push(`${pkg.name}: o executável ${nome} aponta para ${alvo}, que não está no pacote`);
        continue;
      }
      if (!readFileSync(join(pkgDir, caminho), 'utf8').startsWith('#!/usr/bin/env node\n')) problemas.push(`${pkg.name}: ${alvo} não começa com #!/usr/bin/env node`);
      // O pacote só de linha de comando roda a partir do tarball, fora do repositório: prova que ele se basta.
      // (O simulador já é importado acima pelo `exports`, e a CLI dele sobe um servidor.)
      if (subpaths.length) continue;
      try {
        const versao = execFileSync(process.execPath, [join(pkgDir, caminho), '--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20_000 }).trim();
        if (versao !== pkg.version) problemas.push(`${pkg.name}: ${nome} --version respondeu "${versao.slice(0, 40)}" (esperado ${pkg.version})`);
      } catch (e) {
        problemas.push(`${pkg.name}: ${nome} --version não roda (${(e as Error).message.split('\n')[0]})`);
      }
    }
    console.log(`pacote ${pkg.name}@${pkg.version}: ${arquivos.length} arquivos, ${(statSync(tgz).size / 1024).toFixed(1)} KB, ${subpaths.length} subpath(s), ${binarios.length} executável(is)`);
  }
  if (git('status', '--porcelain', '--', ...PACOTES) !== antes) problemas.push('o postpack não devolveu as pastas dos pacotes ao estado do repositório');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (problemas.length) {
  console.error(`conferir-pacotes: ${problemas.length} problema(s)\n  ${problemas.join('\n  ')}`);
  process.exit(1);
}
console.log('conferir-pacotes: ok');
