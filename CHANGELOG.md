# Changelog

Mudanças relevantes para quem usa o `nfse-lite`, o `@nfse-lite/mock` e o `@nfse-lite/mcp`. As versões seguem o [SemVer](https://semver.org/lang/pt-BR/). A partir da 1.0, mudança que quebra a API só sai em versão major.

## @nfse-lite/mcp 1.0.0 (23/12/2026)

Primeira versão do [`@nfse-lite/mcp`](https://www.npmjs.com/package/@nfse-lite/mcp), na tag `latest`. Traz embutido o `nfse-lite` 1.0.0. O `nfse-lite` e o `@nfse-lite/mock` não mudaram.

- **Servidor MCP da NFS-e Nacional**, para agentes de IA (Claude, Cursor, VS Code e qualquer cliente MCP), por stdio. Só leitura: não emite, não cancela e não substitui nota. Sem dependências: traz o `nfse-lite` embutido e não usa o SDK do MCP. Veja o [README](packages/mcp/README.md).
- **Ferramentas locais**, sem certificado: `explicar_erro` (catálogo dos 616 códigos de rejeição), `exige_ibscbs` (obrigatoriedade do grupo IBS/CBS, com a norma), `montar_dps` (monta e confere a DPS 1.02 sem assinar nem enviar) e `situacao`.
- **Consultas**, com o certificado A1: `consultar_nfse` (com a situação de cancelamento), `consultar_dps`, `listar_eventos_nfse`, `listar_documentos` (distribuição do ADN) e `parametros_municipais`. Toda NFS-e e todo evento chegam ao agente com a assinatura da SEFIN já conferida.
- **Protocolo:** MCP `2026-07-28` (sem estado) e as versões anteriores com `initialize`, até a `2024-11-05`.

## 1.0.0 (22/12/2026)

Primeira versão estável. Publicada pelo CI com *trusted publishing* e proveniência do npm, aprovada pelo mantenedor. Testada de ponta a ponta na produção restrita da SEFIN e do ADN: emissão nacional e de exportação, reenvio idempotente, consultas, cancelamento, substituição, distribuição e parâmetros municipais, com a revogação ligada.

### nfse-lite

- **Revogação opcional** dos certificados que assinam as respostas da SEFIN e do ADN (`assinatura: { revogacao: true }`): LCR e OCSP, sem dependências, com cache e falha fechada. Desligada por padrão. Veja a [referência da SEFIN](docs/sefin.md#revogação-opcional).

### @nfse-lite/mock

- **Confere a assinatura da DPS e do pedido de evento**, como a SEFIN: sem assinatura, E0717; assinatura que não confere, E0714. Implementação própria (C14N inclusiva e exclusiva), sem importar o SDK. Quem testava com DPS sem assinatura passa `conferirAssinatura: false` (ou `--sem-conferir-assinatura`).

## 1.0.0-rc.0 (22/12/2026)

Primeira versão publicada no npm: [`nfse-lite`](https://www.npmjs.com/package/nfse-lite) e [`@nfse-lite/mock`](https://www.npmjs.com/package/@nfse-lite/mock), na tag `next`.

### nfse-lite

- **`nfse-lite/cert`:** lê o certificado A1 (PKCS#12) só com o `node:crypto`, inclusive os arquivos no formato legado (RC2-40 e 3DES) que o Node sozinho não abre. Extrai o CNPJ, o CPF e o CPF do responsável dos campos ICP-Brasil e entrega a chave e o certificado prontos para o mTLS.
- **`nfse-lite/dps`:**
  - tipos e validação gerados dos XSDs oficiais dos leiautes 1.01 e 1.02 (NT 009, com o grupo IBS/CBS);
  - XML escrito direto em forma canônica (C14N);
  - assinatura XMLDSig com RSA-SHA256 por padrão, e RSA-SHA1 quando pedido;
  - DPS e pedidos de evento.
- **`nfse-lite/montar`:** monta a DPS 1.02 a partir de dados de negócio (Id, datas no fuso de Brasília, regime do Simples, valores com 2 casas). Antes de enviar, confere uma lista fechada de regras da SEFIN: o grupo IBS/CBS, o tomador, a retenção do ISSQN e a emissão no futuro.
- **`nfse-lite/sefin`:**
  - emissão idempotente: se a resposta se perde, o cliente consulta antes de reenviar e nunca duplica a nota;
  - substituição, consultas, cancelamento e demais eventos;
  - a assinatura da SEFIN é conferida em toda NFS-e e todo evento, até a raiz ICP-Brasil.
- **`nfse-lite/adn`:** distribuição por NSU, eventos de uma NFS-e e parâmetros municipais (alíquotas, convênio, retenções).
- **`nfse-lite/erros`:** os 616 códigos de rejeição da SEFIN e do ADN, gerados das planilhas oficiais, com a regra e o campo envolvido.
- **`nfse-lite/regras`:** quando o grupo IBS/CBS é obrigatório, por data, hipótese e norma (Atos Conjuntos RFB/CGIBS nº 4 e nº 7/2026), em dados versionados.
- **Erros tipados:**
  - `ErroValidacao`: antes de enviar;
  - `ErroSefin`: a SEFIN recusou;
  - `ErroComunicacao` (e `ErroAssinatura`): sem resposta utilizável, com `enviado` dizendo se a nota pode existir.
- **Tamanho:** zero dependências em runtime. O caminho de emissão tem 40,8 KB gzip, ou 46,3 KB com o montador.

### @nfse-lite/mock

- Simulador da SEFIN Nacional e do ADN com mTLS e assinatura real, imitando os comportamentos observados na produção restrita. Roda em código, pela CLI (`nfse-lite-mock`) ou no Docker. Sem dependências.
