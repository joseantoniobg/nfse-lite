# Especificações oficiais

Cópias, sem edição, dos artefatos publicados pelo Comitê Gestor da NFS-e e pela SEFIN Nacional. São usadas pela geração de código e pelos testes. Para atualizar, substitua pela versão nova, ajuste esta tabela e rode `pnpm codegen`. Correções a erros dos artefatos ficam no gerador (`tools/xsd-codegen/quirks.ts`, `tools/catalogo-erros/caminhos.ts`, `tools/catalogo-erros/observados.ts`), nunca aqui.

Baixados em 21/12/2026 da [documentação atual](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual). As planilhas vêm de `<url>/@@download/file`; sem esse sufixo, a gov.br devolve a página HTML. O SHA-256 abaixo está truncado em 16 caracteres.

| Arquivo | Origem | SHA-256 | Usado por |
|---|---|---|---|
| `xsd/1.01/` | `esquemas-xsd-v1.01-20260209.zip` (produção, leiaute 1.01: NT 004 + NT 007, endpoint `/SefinNacional`) | conteúdo: `20e57654bdd9e172` | `tools/xsd-codegen` |
| `xsd/1.02/` | `esquemas-xsd-v1.02-20261208.zip` (leiaute 1.02, NT 009, endpoint `/v2`; idêntico ao da produção restrita) | conteúdo: `ad2ca6a302222d3c` | `tools/xsd-codegen` |
| `anexos/anexo-i-sefin-adn-dps-nfse-snnfse-v1.01-20260209.xlsx` | Anexo I (DPS/NFS-e), leiaute 1.01 | `de5bc492959eadc8` | `tools/catalogo-erros` |
| `anexos/anexo-ii-sefin-adn-pedregevt-evt-snnfse-v1.01-20260122.xlsx` | Anexo II (eventos), leiaute 1.01 | `5abe83d7e51023ff` | `tools/catalogo-erros` |
| `anexos/anexo-i-sefin-adn-dps-nfse-snnfse-v1-02-20261210.xlsx` | Anexo I (DPS/NFS-e), leiaute 1.02 | `8cfdca673129cba1` | `tools/catalogo-erros` |
| `anexos/anexo-ii-sefin-adn-pedregevt-evt-snnfse-v1.02-20261208.xlsx` | Anexo II (eventos), leiaute 1.02 | `134e0cc3a449c7b7` | `tools/catalogo-erros` |
| `openapi/sefin-v1.01.json` | `https://sefin.nfse.gov.br/SefinNacional/swagger/docs/v1` (exige mTLS) | `301f613eae174aff` | referência |
| `openapi/sefin-v1.02.json` | `https://sefin.nfse.gov.br/v2/swagger/docs/v1` (exige mTLS) | `324155840c36d008` | referência |
| `openapi/sefin-producao-restrita.json` | `https://sefin.producaorestrita.nfse.gov.br/SefinNacional/swagger/docs/v1` (exige mTLS; `/v2` não existe lá) | `b19c56b0afc707a6` | referência |
| `openapi/adn-contribuintes.json` | `https://adn.nfse.gov.br/contribuintes/swagger/v1/swagger.json` (exige mTLS; o da produção restrita tem os mesmos caminhos e esquemas) | `cf7cc0568e942eaa` | `tools/catalogo-erros` (tabela "Mensagens de erro"), referência |
| `openapi/adn-parametrizacao.json` | `https://adn.nfse.gov.br/parametrizacao/swagger/v1/swagger.json` (exige mTLS; idêntico ao da produção restrita) | `23354e357734613b` | referência |
| `openapi/adn-recepcao-v2.json` | `https://adn.nfse.gov.br/v2/adn/swagger/v2/swagger.json` (exige mTLS; recepção de lotes pelos municípios, fora do escopo do SDK) | `35a78d8430c04df3` | referência |

O Swagger difere da API real em vários pontos (veja `docs/sefin.md` e `docs/adn.md`). O código segue a API real.
