# Lançamento: checklist

Passos para publicar uma versão. Os passos marcados com **(externo)** tornam algo público e só são feitos com o OK do mantenedor. Este documento não vai para o site.

## Antes

1. `pnpm verificar` verde. Inclui a conferência dos pacotes como o npm os entrega (`scripts/conferir-pacotes.ts`).
2. CI verde na `main`.
3. E2E local na produção restrita, com o ciclo completo: `node scripts/spike-emitir.ts --montar --enviar --ciclo --nacional --revogacao`, mais `--enviar --substituir`, `--enviar --alg sha1` e `node scripts/spike-adn.ts`. A saída vai mascarada.
4. Versão igual nos `package.json` de `packages/core`, `packages/mock` e `packages/mcp` (e em `packages/mcp/src/versao.ts`, que um teste compara) e entrada no `CHANGELOG.md`.
5. Scan de privacidade do histórico inteiro, se entrou commit com dado sensível desde a última versão.

## Publicar

1. **(externo) Repositório público:** `gh repo edit joseantoniobg/nfse-lite --visibility public --accept-visibility-change-consequences`. Depois disso, proteger a `main` (exigir o CI), o que no plano gratuito só existe em repositório público.
2. **(externo) Site:** `cd site && npm ci --ignore-scripts && npm run deploy`. Depois, conferir:
   - `curl -sI https://nfse.jabg.com.br/` responde 200;
   - `curl -sI https://nfse.codinova.com.br/` e `curl -sI https://nfse.dojose.com.br/` respondem 301 para ele.
3. **(externo) Tag e release:** `git tag v<versão> && git push origin v<versão>`, e depois `gh release create v<versão> --notes-file <trecho do CHANGELOG>` (com `--prerelease` para uma `rc`). A tag dispara o workflow do benchmark, e a release dispara o `Publicar`.
4. **(externo) npm:** o workflow `Publicar` (`.github/workflows/publicar.yml`) confere que a tag é igual à versão dos três pacotes, roda o `pnpm verificar` e monta os tarballs (`npm pack`) num job sem OIDC. Depois, num job por pacote que não faz checkout nem instala dependências, faz `npm stage publish --provenance` do tarball. Pacote já publicado nessa versão é pulado, e se um job falhar, "Re-run failed jobs" refaz só ele. Ele usa *trusted publishing*: o GitHub entrega um token OIDC de vida curta, e não há token do npm guardado no repositório. A tag do npm sai da versão: `next` para versão com `-` (como `1.0.0-rc.1`), `latest` para as demais.

   A versão fica em estágio, fora do ar, até o mantenedor aprovar com 2FA no próprio terminal:

   ```sh
   npm stage list nfse-lite
   npm stage list @nfse-lite/mock
   npm stage list @nfse-lite/mcp
   npm stage approve <id>   # um por pacote; npm stage download <id> baixa o tarball para conferir antes
   ```

   Se o `approve` responder `409` ("automated review hasn't finished"), o npm ainda está revisando o pacote. Basta esperar alguns minutos e repetir: o estágio continua válido. Para recusar, use `npm stage reject <id>`.

   A `1.0.0` do `nfse-lite` e do `@nfse-lite/mock` saiu assim em 22/12/2026: os dois pacotes foram preparados pelo CI, com proveniência no log do Sigstore, e aprovados pelo mantenedor (o mock depois de um `409`). Num projeto vazio, depois de `npm install nfse-lite @nfse-lite/mock`, o `npm audit signatures` confirma a proveniência dos dois. A `next` não acompanha a `latest` sozinha. Para apontá-la para a versão estável, rode `npm dist-tag add <pacote>@<versão> next`, com 2FA. O registro pode segurar a versão aprovada por alguns minutos, e nesse tempo `npm view` mostra um `0.0.0-stage`. Confira no fim com `npm view <pacote> dist-tags`.

### Configuração única do trusted publishing (uma vez por pacote)

- **GitHub:** o ambiente `npm` do repositório aceita só tags `v*`. Ele foi criado com `gh api -X PUT repos/joseantoniobg/nfse-lite/environments/npm -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'`, seguido de `gh api -X POST repos/joseantoniobg/nfse-lite/environments/npm/deployment-branch-policies -f name='v*' -f type=tag`.
- **npm**, no terminal do mantenedor, com login e 2FA:

  ```sh
  npm trust github nfse-lite --repo joseantoniobg/nfse-lite --file publicar.yml --env npm --allow-stage-publish
  npm trust github @nfse-lite/mock --repo joseantoniobg/nfse-lite --file publicar.yml --env npm --allow-stage-publish
  npm trust github @nfse-lite/mcp --repo joseantoniobg/nfse-lite --file publicar.yml --env npm --allow-stage-publish
  ```

  Só com `--allow-stage-publish`, sem `--allow-publish`: o CI consegue preparar a versão, mas não publicá-la. Confira com `npm trust list <pacote>`.
- **Acesso dos pacotes:** na página de cada pacote no npm (Settings → Publishing access), escolha "Require two-factor authentication and disallow tokens". O trusted publishing continua funcionando.

### Publicação manual (como saiu a `1.0.0-rc.0`, em 22/12/2026)

Sem o CI, em `packages/core` e depois em `packages/mock`, rode `npm publish --tag <tag>`. O `prepack` monta o pacote, e o `postpack` restaura a árvore. Para conta nova, o npm só oferece chave de segurança no 2FA (Touch ID, passkey ou chave física), e sem `--otp` o CLI abre a confirmação no navegador. Passe a `--tag` mesmo com o `publishConfig`: o npm 11 anunciou `latest` sem ela. Na primeira publicação, o registro apontou a `latest` para a rc nos dois pacotes.

### `@nfse-lite/mcp`: primeira publicação (23/12/2026)

O *trusted publishing* só pode ser configurado para um pacote que já existe no npm. Por isso, a primeira versão do servidor MCP (`packages/mcp`) saiu à mão, e só depois ele entrou no workflow `Publicar`. Um pacote novo segue a mesma ordem, toda com o OK do mantenedor:

1. **(externo)** Primeira versão à mão, na pasta do pacote: `npm publish --tag <tag>` (o `prepack` compila, embute o core e monta README e LICENSE). O pacote leva o core da árvore no momento do `npm pack`: publique a partir de um commit em que o core seja o da versão publicada.
2. **(externo)** `npm trust github <pacote> ...` e o acesso do pacote, como na configuração única acima.
3. No `publicar.yml`, incluir o pacote nos dois laços (`for p in ...`) e na matriz. A partir daí ele sai junto com os outros.
4. Conferir: `npx -y @nfse-lite/mcp --version` num diretório vazio, e `claude mcp add nfse -- npx -y @nfse-lite/mcp` seguido de `claude mcp list` (o servidor deve aparecer conectado).

A `1.0.0` do `@nfse-lite/mcp` foi publicada pelo mantenedor a partir do commit `a4dd0af` da `main`, em que o `packages/core` é idêntico ao da tag `v1.0.0`. O registro mostrou o `0.0.0-stage` por cerca de dez minutos antes da `1.0.0`. Essa versão não tem proveniência, porque não saiu pelo CI: a proveniência começa na próxima.

## Depois

- Conferir a página do pacote no npm: o README, os links e o gráfico.
- `npm install nfse-lite` num projeto vazio (ou `@next`, para uma rc), importar cada subpath e conferir os tipos; `npx nfse-lite-mock` deve subir o simulador.
- Na página do pacote no npm, conferir o selo de proveniência, que aponta para o commit e o workflow.
