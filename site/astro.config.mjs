// Site de documentação do nfse-lite. Os textos vêm de docs/*.md e dos READMEs
// dos pacotes (scripts/sincronizar.mjs); só a home e o guia inicial moram aqui.
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://nfse.jabg.com.br',
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [
    starlight({
      title: 'nfse-lite',
      description: 'SDK em TypeScript para a NFS-e Nacional, sem dependências em runtime e pronto para o IBS/CBS.',
      locales: { root: { label: 'Português', lang: 'pt-BR' } },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/joseantoniobg/nfse-lite' }],
      lastUpdated: false,
      sidebar: [
        { label: 'Começando', items: [{ slug: 'guias/comecando' }] },
        {
          label: 'Referência',
          items: [
            { slug: 'referencia/montar' },
            { slug: 'referencia/sefin' },
            { slug: 'referencia/adn' },
            { slug: 'referencia/regras' },
            { slug: 'referencia/erros' },
            { slug: 'referencia/leiaute' },
          ],
        },
        { label: 'Ferramentas', items: [{ slug: 'ferramentas/simulador' }, { slug: 'benchmark' }] },
        { label: 'Bastidores', items: [{ slug: 'bastidores' }] },
      ],
    }),
  ],
});
