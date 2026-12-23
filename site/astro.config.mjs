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
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/joseantoniobg/nfse-lite' },
        { icon: 'npm', label: 'npm', href: 'https://www.npmjs.com/package/nfse-lite' },
      ],
      lastUpdated: false,
      // Padrão visual do jabg.com.br: fontes servidas pelo próprio site (sem Google Fonts) e tema só escuro.
      customCss: [
        '@fontsource-variable/inter',
        '@fontsource-variable/space-grotesk',
        '@fontsource-variable/jetbrains-mono',
        './src/styles/tema.css',
      ],
      components: {
        Hero: './src/components/Hero.astro',
        Footer: './src/components/Footer.astro',
        SiteTitle: './src/components/SiteTitle.astro',
        ThemeProvider: './src/components/ThemeProvider.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
      },
      expressiveCode: {
        themes: ['github-dark-default'],
        styleOverrides: {
          borderRadius: '0.75rem',
          borderColor: 'rgba(255, 255, 255, 0.1)',
          codeBackground: 'rgba(8, 8, 15, 0.6)',
          codeFontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
          uiFontFamily: "'Inter Variable', system-ui, sans-serif",
          frames: { shadowColor: 'transparent', editorTabBarBackground: 'rgba(255, 255, 255, 0.04)', terminalTitlebarBackground: 'rgba(255, 255, 255, 0.04)' },
        },
      },
      sidebar: [
        { label: 'Guias', items: [{ slug: 'guias/comecando' }, { slug: 'guias/migrar' }] },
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
        { label: 'Ferramentas', items: [{ slug: 'ferramentas/mcp' }, { slug: 'ferramentas/simulador' }, { slug: 'benchmark' }] },
        { label: 'Bastidores', items: [{ slug: 'bastidores' }] },
      ],
    }),
  ],
});
