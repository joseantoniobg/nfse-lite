# nfse-lite: regras do projeto

SDK em TypeScript para a NFS-e Nacional (SEFIN Nacional e ADN). O diferencial é o tamanho e o consumo mínimos, provados por benchmark público, e o leiaute da reforma tributária (IBS/CBS). Plano: `docs/plano.md`.

## Invariantes (valem como requisito em revisão)

1. **Zero dependências de runtime.** `packages/core`, `packages/mock` e `packages/mcp` só importam caminhos relativos e módulos `node:`. O `packages/mcp` (servidor MCP, sem o SDK do MCP) importa o core por caminho relativo e o leva embutido no pacote. Nada de node-forge, xml-crypto, axios, fast-xml-parser etc. Dependência de desenvolvimento só com motivo forte. O `scripts/gates.ts` confere isso.
2. **Node ≥ 22, ESM, TypeScript estrito** com `erasableSyntaxOnly`: sem `enum`, `namespace` ou parameter properties. Os imports usam a extensão `.ts`, e o build reescreve para `.js`.
3. **Orçamento de tamanho:** caminho de emissão ≤ 50 KB gzip e JS de runtime ≤ 200 KB (`scripts/gates.ts`; era 150 KB até 22/12/2026, quando entrou o montador de DPS). Código de uso raro fica atrás de `import()` dinâmico, como o RC2 e cada leiaute.
4. **Desempenho é afirmação medida.** Nada de "mais rápido" sem número do benchmark reproduzível.
5. **XML canônico na escrita.** O writer emite direto em C14N 1.0 inclusiva (escapes de `xml/writer.ts`, atributos ordenados), então assinar é só hash e `crypto.sign`, sem DOM. Qualquer XML que entra num digest precisa sair por esse caminho. Na leitura (conferir a assinatura da SEFIN), `xml/c14n.ts` lê e canonicaliza. Ele recusa o que não entende, em vez de interpretar pela metade.
6. **Código gerado:** `packages/core/src/schema/generated/` sai de `pnpm codegen` a partir de `spec/xsd/`. Não se edita à mão. Correções aos XSDs oficiais ficam só em `tools/xsd-codegen/quirks.ts`, com o motivo.
7. **Comportamento real da SEFIN vence a documentação.** Quando a API real difere do Swagger ou do manual (caixa de campos, `idDps` com o Id da NFS-e, `/dps/{42 dígitos}`, gzip em base64 duplo na consulta de evento; no ADN, `cnpjConsulta` obrigatório na distribuição e código de serviço `01.01.01.000` na parametrização), o código trata os dois formatos, comenta a diferença e o simulador (`packages/mock`, SEFIN e ADN, usado nos testes) imita o real. O mock não importa o SDK.
8. **Erros:** `ErroValidacao` (leiaute, antes de assinar), `ErroSefin` (a SEFIN respondeu e recusou; repetir não adianta) e `ErroComunicacao` (sem resposta utilizável; `enviado` diz se pode ter sido processado). `ErroAssinatura` é uma `ErroComunicacao`: a resposta chegou, mas a assinatura da SEFIN não confere. A emissão nunca pode duplicar nota nem devolver nota de outra DPS.
9. **Textos ao usuário, nomes de domínio e documentação em pt-BR**, com acentos.
10. **Regras de calendário são dados versionados** (`packages/core/src/regras/`). Cada versão cita a norma, a data de publicação e o link do texto oficial (PDF do CGIBS, DOU, gov.br/nfse). Fonte secundária (blog, notícia) não vira dado. Calendário novo é uma versão nova da regra, sem apagar a anterior.
11. **O servidor MCP é só de leitura.** `packages/mcp` não emite, não cancela e não substitui nota: contra a SEFIN e o ADN só faz `GET`, e um teste confere isso. Nenhuma ferramenta recebe caminho de arquivo, senha ou endereço (isso vem só das variáveis de ambiente). Ferramenta que escreve só entra com decisão explícita do mantenedor.

## Dados e segredos

- O certificado A1 real e a senha ficam só no `.env.local` (gitignored). Os scripts imprimem só dados públicos.
- **Dados reais de contribuintes nunca entram no repositório:** CNPJ, CPF, IM, município, nomes, endereços, chaves de acesso e XMLs de notas reais. Testes e documentação usam dados fictícios (CNPJ `12345678000195`, município `3550308`). O `scripts/gates.ts` procura os valores do `.env.local` e do certificado em todo arquivo versionável.
- `spike-out/` (XMLs reais da produção restrita) é gitignored.
- Testes E2E contra a produção restrita rodam só localmente (`scripts/spike-emitir.ts`), nunca no CI.

## Site de documentação

`site/` (Astro Starlight, Worker do Cloudflare, https://nfse.jabg.com.br). As páginas de referência são copiadas de `docs/` e dos READMEs dos pacotes: a fonte é sempre o original. `docs/plano.md` não vai para o site. Publicar (`npm run deploy` em `site/`) é ação externa: só com o OK do usuário, e nunca pelo CI.

## Verificação

```bash
pnpm verificar   # typecheck, código gerado em dia, testes, gates
```

Os testes usam `node:test` e precisam de `pnpm fixtures` (OpenSSL 3, para os certificados de cliente falsos; o mock gera os do servidor sozinho) e do `xmllint` para os testes de conformidade.
