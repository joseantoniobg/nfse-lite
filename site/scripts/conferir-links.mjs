// Depois do build: todo link e imagem internos do dist/ aponta para uma página ou um
// arquivo que existe, e toda âncora para um id dessa página.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '..', 'dist');
const paginas = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html'));
const ids = new Map();
const idsDe = (arquivo) => {
  if (!ids.has(arquivo)) ids.set(arquivo, new Set([...readFileSync(arquivo, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return ids.get(arquivo);
};
const quebrados = [];
for (const p of paginas) {
  const html = readFileSync(join(dist, p), 'utf8');
  for (const [, href] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(href)) continue;
    const [caminho, ancora] = href.split('#');
    let alvo;
    if (!caminho) alvo = join(dist, p);
    else if (!caminho.startsWith('/')) continue;
    else alvo = caminho.endsWith('/') ? join(dist, caminho, 'index.html') : join(dist, caminho);
    if (!existsSync(alvo)) quebrados.push(`${p}: ${href}`);
    else if (ancora && alvo.endsWith('.html') && !idsDe(alvo).has(decodeURIComponent(ancora))) quebrados.push(`${p}: ${href} (âncora)`);
  }
}
if (quebrados.length) {
  console.error(`conferir-links: ${quebrados.length} link(s) quebrado(s)\n  ${quebrados.join('\n  ')}`);
  process.exit(1);
}
console.log(`conferir-links: ${paginas.length} páginas, nenhum link interno quebrado`);
