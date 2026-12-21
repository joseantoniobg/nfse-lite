# S0 — Spike: leitura do certificado A1 sem node-forge

> 21/12/2026. Resultado parcial da semana 0 (seção 10 do [plano](plano.md)).

## O que foi feito

- `packages/core/src/cert/`: leitor ASN.1 (DER e BER indefinido), PKCS#12 completo sobre `node:crypto`, RC2 em TS carregado sob demanda, extração de CNPJ/CPF do otherName ICP-Brasil.
- `scripts/gen-fixtures.sh`: CA falsa + e-CNPJ de teste com os campos ICP-Brasil, exportado em 15 variações de `.pfx`.
- 31 testes passando (`pnpm test`); typecheck estrito limpo.

| Variação | Cifra dos certificados | Cifra da chave | MAC |
|---|---|---|---|
| moderno (OpenSSL 3) | PBES2 AES-256, PRF SHA-256 | idem | SHA-256 |
| legado (`-legacy`, Windows antigo) | **RC2-40** | 3DES | SHA-1 |
| rc2-128 | RC2-128 | RC2-128 | SHA-1 |
| 3des, 3des-2chaves, aes128-sha1 | ... | ... | SHA-1 |
| sem MAC, MAC SHA-512, sem cifra, sem cadeia | ... | ... | ... |
| senha vazia, senha com acentos (moderno e legado) | ... | ... | ... |

RC2 conferido também contra os 7 vetores de teste da RFC 2268.

## Primeira medição contra o node-forge

Mesmo Mac (Node 24.21), mesmo `.pfx`, 200 leituras seguidas, 3 rodadas (mediana). Os dois lados terminam com chave e certificados em PEM, que é o que os SDKs entregam ao TLS. O Node vazio ocupa 41,8 MB de RSS.

| Arquivo | Métrica | nfse-lite | node-forge | Diferença |
|---|---|---|---|---|
| moderno (AES-256) | tempo por leitura | **0,93 ms** | 13,6 ms | **14,6× mais rápido** |
| | RSS a mais depois de 200 leituras | **10,9 MB** | 73,8 MB | **6,8× menos** |
| legado (RC2-40 + 3DES) | tempo por leitura | **3,2 ms** | 7,4 ms | **2,3× mais rápido** |
| | RSS a mais depois de 200 leituras | **13,0 MB** | 72,7 MB | **5,6× menos** |
| ambos | tempo de `import` | **~2,5 ms** | ~9,5 ms | ~3,8× |
| ambos | tamanho em disco | **60 KB** (`dist/cert`, com `.d.ts`) | 1,8 MB | 30× |

### Com um certificado A1 real

e-CNPJ A1 recente, de uma AC da ICP-Brasil, sem cadeia no arquivo. Mesmo método, 200 leituras, mediana de 3 rodadas:

| Métrica | nfse-lite | node-forge | Diferença |
|---|---|---|---|
| tempo por leitura | **1,73 ms** | 3,97 ms | **2,3× mais rápido** |
| RSS a mais depois de 200 leituras | **6,5 MB** | 39,7 MB | **6,1× menos** |
| RSS total do processo | **64 MB** | 102 MB | |

**Esse certificado, emitido em 2026, usa RC2-40** nos certificados e 3DES na chave, com MAC SHA-1 de 1.024 iterações. O Node sozinho não o abre: `tls.createSecureContext({ pfx })` falha com `ERR_CRYPTO_UNSUPPORTED_OPERATION: Unsupported PKCS12 PFX data`. É por isso que os SDKs dependem do node-forge, e por isso o nosso RC2 em TS é necessário, não um detalhe.

Outras observações do certificado real:

- O CPF do responsável fica no otherName `2.16.76.1.3.4` (e-CNPJ), não no `2.16.76.1.3.1` (e-CPF). O leitor agora expõe os dois separados: `cpf` e `cpfResponsavel`.
- O arquivo **não traz a cadeia**. A intermediária está no AIA. Ainda falta verificar se o mTLS da SEFIN exige que o cliente a envie.

Ressalvas: é um micro-benchmark de uma peça só, numa máquina, e não o SDK inteiro. O benchmark oficial (seção 9 do plano) roda os SDKs completos, isolados, no CI.

## Falta na S0

1. ~~Testar o leitor com o certificado real~~ feito: abre, 2,3× mais rápido que o node-forge.
2. Verificar se o mTLS da SEFIN aceita o certificado sem a cadeia intermediária.
3. Montar uma DPS v1.02 mínima, assinar (XMLDSig enveloped, RSA-SHA256, C14N) e enviar à produção restrita.
4. Baseline de memória e cold start dos SDKs concorrentes completos.
