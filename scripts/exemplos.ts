// Compila os exemplos do guia do site contra o código do SDK: se a API mudar e
// o guia não, o `pnpm verificar` falha. Cada bloco ```ts do guia entra num
// arquivo só, com os imports de `nfse-lite/*` trocados pelo fonte.
//
//   node scripts/exemplos.ts
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const GUIAS = ['site/src/content/docs/guias/comecando.md'];
const pkg = JSON.parse(readFileSync(join(raiz, 'packages/core/package.json'), 'utf8')) as { exports: Record<string, { default: string }> };
const dir = mkdtempSync(join(tmpdir(), 'nfse-lite-exemplos-'));
try {
  for (const guia of GUIAS) {
    const blocos = [...readFileSync(join(raiz, guia), 'utf8').matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1]!);
    if (!blocos.length) throw new Error(`${guia}: nenhum bloco ts`);
    const linhas = blocos.join('\n').split('\n');
    const fonte = (sub: string) => {
      const alvo = pkg.exports[`./${sub}`]?.default;
      if (!alvo) throw new Error(`${guia}: subpath inexistente nfse-lite/${sub}`);
      const ts = join(raiz, 'packages/core', alvo.replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '.ts'));
      return relative(dir, ts);
    };
    const imports = linhas.filter((l) => l.startsWith('import ')).map((l) => l.replace(/'nfse-lite\/([\w-]+)'/, (_, s: string) => `'${fonte(s)}'`));
    const corpo = linhas.filter((l) => !l.startsWith('import '));
    // Sem declarações artificiais: os blocos, na ordem, têm de formar um programa completo.
    writeFileSync(join(dir, 'guia.ts'), [...imports, ...corpo, 'export {};'].join('\n'));
  }
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(
    join(dir, 'tsconfig.json'),
    JSON.stringify({
      extends: join(raiz, 'tsconfig.base.json'),
      compilerOptions: { noEmit: true, types: ['node'], typeRoots: [join(raiz, 'node_modules/@types')] },
      files: ['guia.ts'],
    }),
  );
  execFileSync(join(raiz, 'node_modules/.bin/tsc'), ['-p', join(dir, 'tsconfig.json')], { stdio: 'inherit' });
  console.log(`exemplos: ${GUIAS.length} guia(s) compilam contra o SDK`);
} catch (e) {
  console.error('exemplos: o guia não compila contra o SDK');
  process.exitCode = 1;
  if (!(e instanceof Error && 'status' in e)) throw e;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
