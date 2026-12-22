// Copia a documentação do repositório (fonte única) para o Starlight:
// tira o título "# ..." para o frontmatter e reescreve os links relativos.
// Link para um documento publicado vira rota do site; o resto vira link do
// GitHub. As páginas geradas ficam fora do git (.gitignore).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const destino = join(import.meta.dirname, '..', 'src', 'content', 'docs');
const GITHUB = 'https://github.com/joseantoniobg/nfse-lite/blob/main/';

// Caminho no repositório -> rota no site. Só entra o que está aqui: docs/plano.md é interno.
const PAGINAS = {
  'docs/montar.md': 'referencia/montar',
  'docs/sefin.md': 'referencia/sefin',
  'docs/adn.md': 'referencia/adn',
  'docs/regras.md': 'referencia/regras',
  'docs/erros.md': 'referencia/erros',
  'docs/leiaute.md': 'referencia/leiaute',
  'packages/mock/README.md': 'ferramentas/simulador',
  'packages/bench/README.md': 'benchmark',
};
// Nunca publicados nem linkados: o plano é interno, e o spike é o diário da S0.
const INTERNOS = ['docs/plano.md', 'docs/s0-spike.md'];
// Títulos curtos para o menu (o H1 do arquivo continua como título da página).
const MENU = {
  'referencia/montar': 'Montador de DPS',
  'referencia/sefin': 'SEFIN: emissão e eventos',
  'referencia/adn': 'ADN: distribuição e parâmetros',
  'referencia/regras': 'Regras do IBS/CBS',
  'referencia/erros': 'Catálogo de erros',
  'referencia/leiaute': 'Leiaute e validação',
  'ferramentas/simulador': 'Simulador da SEFIN',
  benchmark: 'Benchmark',
};

const geradas = new Set(Object.values(PAGINAS).map((r) => r.split('/')[0]));
for (const d of geradas) if (d !== 'benchmark') rmSync(join(destino, d), { recursive: true, force: true });
rmSync(join(destino, 'benchmark.md'), { force: true });

for (const [origem, rota] of Object.entries(PAGINAS)) {
  let texto = readFileSync(join(raiz, origem), 'utf8');
  const h1 = /^# (.+)\n+/.exec(texto);
  if (!h1) throw new Error(`${origem} sem título "# ..." na primeira linha`);
  texto = texto.slice(h1[0].length);
  const dir = posix.dirname(origem);
  texto = texto.replace(/\]\(([^)\s]+)\)/g, (todo, alvo) => {
    if (/^(https?:|mailto:|#)/.test(alvo)) return todo;
    const [caminho, ancora = ''] = alvo.split('#');
    const repo = posix.normalize(posix.join(dir, caminho));
    if (repo.startsWith('..')) throw new Error(`${origem}: link para fora do repositório: ${alvo}`);
    const pagina = PAGINAS[repo];
    if (pagina) return `](/${pagina}/${ancora ? `#${ancora}` : ''})`;
    // Documento interno não ganha link a partir do site.
    if (INTERNOS.includes(repo)) throw new Error(`${origem}: link para documento interno: ${alvo}`);
    // Link quebrado no repositório vira link quebrado no site: falha aqui.
    if (!existsSync(join(raiz, repo))) throw new Error(`${origem}: link para arquivo inexistente: ${alvo}`);
    return `](${GITHUB}${repo}${ancora ? `#${ancora}` : ''})`;
  });
  const titulo = h1[1].replace(/`/g, '').replace(/"/g, '\\"');
  const frontmatter = `---\ntitle: "${titulo}"\nsidebar:\n  label: "${MENU[rota]}"\neditUrl: false\n---\n\n<!-- Gerado de ${origem} por site/scripts/sincronizar.mjs. Edite o original. -->\n\n`;
  const arquivo = join(destino, `${rota}.md`);
  mkdirSync(dirname(arquivo), { recursive: true });
  writeFileSync(arquivo, frontmatter + texto);
}
console.log(`sincronizar: ${Object.keys(PAGINAS).length} páginas em ${relative(raiz, destino)}`);
