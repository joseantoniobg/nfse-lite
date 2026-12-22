# Site de documentação

Astro Starlight, servido por um Worker do Cloudflare em **https://nfse.jabg.com.br**. O `nfse.codinova.com.br` e o `nfse.dojose.com.br` redirecionam (301) para ele.

## Fonte única

As páginas de referência são cópias de `docs/*.md` e dos READMEs dos pacotes, feitas por `scripts/sincronizar.mjs` a cada `dev` e `build`. Edite o original, nunca a cópia, que fica fora do git. O mapa de quais arquivos entram e em que rota está no próprio script. O `docs/plano.md` e o `docs/s0-spike.md` são internos: não entram nem ganham link a partir do site.

Escritas aqui, só a home (`src/content/docs/index.mdx`) e os guias (`src/content/docs/guias/`). Os blocos `ts` dos guias compilam contra o SDK no `pnpm verificar` (`scripts/exemplos.ts`, na raiz).

## Comandos

```sh
npm ci --ignore-scripts
npm run dev               # http://localhost:4321
npm run build             # sincroniza, gera dist/ e confere os links internos
npm test                  # Worker: redirecionamento e cabeçalhos
npm run conferir-deploy   # wrangler deploy --dry-run
npm run deploy            # publica: só à mão, com wrangler logado na conta do Cloudflare
```

O CI compila e confere o site, mas não publica. Os domínios estão em `wrangler.jsonc` como *custom domains*; as três zonas precisam estar na mesma conta do Cloudflare. Cada *custom domain* cria só o registro do próprio subdomínio: o e-mail e o resto de cada domínio não mudam.
