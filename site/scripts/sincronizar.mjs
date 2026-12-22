// Copia a documentação do repositório (fonte única) para o Starlight:
// tira o título "# ..." para o frontmatter e reescreve os links relativos.
// Link para um documento publicado vira rota do site; o resto vira link do
// GitHub. As páginas geradas ficam fora do git (.gitignore).
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const destino = join(import.meta.dirname, '..', 'src', 'content', 'docs');
// Imagens referenciadas pelos documentos vão para public/img (fora do git).
const imagens = join(import.meta.dirname, '..', 'public', 'img');
const GITHUB = 'https://github.com/joseantoniobg/nfse-lite/blob/main/';

// Caminho no repositório -> rota no site. Só entra o que está aqui: docs/plano.md é interno.
const PAGINAS = {
  'docs/montar.md': 'referencia/montar',
  'docs/sefin.md': 'referencia/sefin',
  'docs/adn.md': 'referencia/adn',
  'docs/regras.md': 'referencia/regras',
  'docs/erros.md': 'referencia/erros',
  'docs/leiaute.md': 'referencia/leiaute',
  'docs/bastidores.md': 'bastidores',
  'packages/mock/README.md': 'ferramentas/simulador',
  'packages/bench/README.md': 'benchmark',
};
// Nunca publicado nem linkado: o plano é interno.
const INTERNOS = ['docs/plano.md'];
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
  bastidores: 'Bastidores: A1 e a 1ª NFS-e',
};

// Limpa o que foi gerado antes: a pasta das rotas com "/", o arquivo das rotas de topo.
for (const rota of Object.values(PAGINAS)) {
  rmSync(join(destino, rota.includes('/') ? rota.split('/')[0] : `${rota}.md`), { recursive: true, force: true });
}

rmSync(imagens, { recursive: true, force: true });

for (const [origem, rota] of Object.entries(PAGINAS)) {
  let texto = readFileSync(join(raiz, origem), 'utf8');
  const h1 = /^# (.+)\n+/.exec(texto);
  if (!h1) throw new Error(`${origem} sem título "# ..." na primeira linha`);
  texto = texto.slice(h1[0].length);
  const dir = posix.dirname(origem);
  texto = texto.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (todo, alt, alvo) => {
    if (/^https?:/.test(alvo)) return todo;
    const repo = posix.normalize(posix.join(dir, alvo));
    if (repo.startsWith('..') || !/\.(svg|png|jpe?g|webp)$/.test(repo) || !existsSync(join(raiz, repo))) {
      throw new Error(`${origem}: imagem inválida ou inexistente: ${alvo}`);
    }
    // Nada de link simbólico: o arquivo copiado tem de ser o do repositório.
    if (lstatSync(join(raiz, repo)).isSymbolicLink() || !realpathSync(join(raiz, repo)).startsWith(realpathSync(raiz) + sep)) {
      throw new Error(`${origem}: imagem fora do repositório ou link simbólico: ${alvo}`);
    }
    const nome = repo.replace(/\//g, '-');
    mkdirSync(imagens, { recursive: true });
    copyFileSync(join(raiz, repo), join(imagens, nome));
    return `![${alt}](/img/${nome})`;
  });
  texto = texto.replace(/\]\(([^)\s]+)\)/g, (todo, alvo) => {
    if (/^(https?:|mailto:|#|\/img\/)/.test(alvo)) return todo;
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
