# Lançamento: checklist

Passos para publicar uma versão. Os passos marcados com **(externo)** tornam algo público e só são feitos com o OK do mantenedor. Este documento não vai para o site.

## Antes

1. `pnpm verificar` verde. Inclui a conferência dos pacotes como o npm os entrega (`scripts/conferir-pacotes.ts`).
2. CI verde na `main`.
3. E2E local na produção restrita, com o ciclo completo: `node scripts/spike-emitir.ts --montar --enviar --ciclo --nacional`. A saída vai mascarada.
4. Versão igual nos dois `package.json` (`packages/core` e `packages/mock`) e entrada no `CHANGELOG.md`.
5. Scan de privacidade do histórico inteiro, se entrou commit com dado sensível desde a última versão.

## Publicar

1. **(externo) Repositório público:** `gh repo edit joseantoniobg/nfse-lite --visibility public --accept-visibility-change-consequences`. Depois disso, proteger a `main` (exigir o CI), o que no plano gratuito só existe em repositório público.
2. **(externo) Site:** `cd site && npm ci --ignore-scripts && npm run deploy`. Depois, conferir:
   - `curl -sI https://nfse.jabg.com.br/` responde 200;
   - `curl -sI https://nfse.codinova.com.br/` e `curl -sI https://nfse.dojose.com.br/` respondem 301 para ele.
3. **(externo) npm** (a `1.0.0-rc.0` saiu assim em 22/12/2026):
   - criar a organização `nfse-lite` no npm, para o escopo do `@nfse-lite/mock`, e ativar o 2FA da conta (para conta nova, o npm só oferece chave de segurança: Touch ID, passkey ou chave física);
   - `npm login`, e conferir com `npm whoami` e `npm org ls nfse-lite`;
   - em `packages/core` e depois em `packages/mock`: `npm publish --tag next`. Sem `--otp`: o CLI abre a confirmação no navegador. O `prepack` monta o pacote, e o `postpack` restaura a árvore.

   Passe `--tag next` mesmo com o `publishConfig`: o npm 11 anunciou `latest` sem ele. Na 1.0, publique com `--tag latest`. Na primeira publicação (22/12/2026), o registro também apontou a `latest` para a rc nos dois pacotes. Confira sempre com `npm view <pacote> dist-tags`.

   O registro responde `202` e segura a versão por alguns minutos antes de liberá-la. Nesse tempo, `npm view` mostra só um `0.0.0-stage` ("placeholder for staged publishing").
4. **(externo) Tag e release:** `git tag v<versão> && git push origin v<versão>`, e depois `gh release create v<versão> --prerelease --notes-file <trecho do CHANGELOG>`. A tag também dispara o workflow do benchmark.

## Depois

- Conferir a página do pacote no npm: o README, os links e o gráfico.
- `npm install nfse-lite@next` num projeto vazio, importar cada subpath e conferir os tipos; `npx nfse-lite-mock` deve subir o simulador.
- Mais adiante: publicar pelo CI com a *trusted publishing* do npm (OIDC) e a proveniência (`--provenance`), que só funcionam a partir do CI.
