/**
 * Prepara a pasta de um pacote para o `npm pack`/`npm publish` (prepack) e a
 * devolve ao estado do repositório depois (postpack).
 *
 * O npm mostra o README.md e inclui o LICENSE da pasta do pacote. Aqui eles
 * vêm do repositório, com os links relativos trocados por absolutos: página
 * publicada no site vira link do site (site/paginas.json); o resto vira link do
 * GitHub; imagem vira link do raw.githubusercontent. Documento interno perde o
 * link e fica só o texto.
 *
 *   node scripts/empacotar.ts <pasta do pacote>              # prepack
 *   node scripts/empacotar.ts <pasta do pacote> --restaurar  # postpack
 */
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(import.meta.dirname, '..');
const REPO = 'https://github.com/joseantoniobg/nfse-lite';
const RAW = 'https://raw.githubusercontent.com/joseantoniobg/nfse-lite/main/';
const mapa = JSON.parse(readFileSync(join(raiz, 'site/paginas.json'), 'utf8')) as {
  site: string;
  internos: string[];
  paginas: Record<string, { rota: string }>;
};

/** README de cada pacote no npm: o core usa o README da raiz; os demais, o próprio. */
const ORIGEM_README: Record<string, string> = { 'packages/core': 'README.md' };

/** Troca os links relativos de um Markdown que está em `origem` (caminho no repositório). */
export function absolutizar(texto: string, origem: string): string {
  const dir = posix.dirname(origem);
  return texto.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, (todo, img: string, rotulo: string, alvo: string) => {
    if (/^(https?:|mailto:|#)/.test(alvo)) return todo;
    const [caminho = '', ancora] = alvo.split('#');
    const repo = posix.normalize(posix.join(dir, caminho));
    if (repo.startsWith('..') || !existsSync(join(raiz, repo))) throw new Error(`${origem}: link para arquivo inexistente: ${alvo}`);
    const sufixo = ancora ? `#${ancora}` : '';
    if (img) return `![${rotulo}](${RAW}${repo})`;
    if (mapa.internos.includes(repo)) return rotulo;
    const pagina = mapa.paginas[repo];
    if (pagina) return `[${rotulo}](${mapa.site}/${pagina.rota}/${sufixo})`;
    return `[${rotulo}](${REPO}/blob/main/${repo}${sufixo})`;
  });
}

// Execução direta (sem import.meta.main, que falta nas primeiras versões do Node 22).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pasta = resolve(process.argv[2] ?? '.');
  const noRepo = relative(raiz, pasta).split('\\').join('/');
  const readme = join(pasta, 'README.md');
  const guardado = join(pasta, '.README.repo.md');
  if (process.argv.includes('--restaurar')) {
    rmSync(join(pasta, 'LICENSE'), { force: true });
    if (existsSync(guardado)) renameSync(guardado, readme);
    else rmSync(readme, { force: true });
  } else {
    const origem = ORIGEM_README[noRepo] ?? `${noRepo}/README.md`;
    const texto = absolutizar(readFileSync(join(raiz, origem), 'utf8'), origem);
    // O README próprio do pacote (versionado) é guardado e volta no postpack.
    if (existsSync(readme) && origem === `${noRepo}/README.md`) renameSync(readme, guardado);
    writeFileSync(readme, texto);
    copyFileSync(join(raiz, 'LICENSE'), join(pasta, 'LICENSE'));
    console.log(`empacotar: README e LICENSE prontos em ${noRepo}`);
  }
}
