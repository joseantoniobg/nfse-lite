# S0 — Spike: certificado A1 e primeira NFS-e sem node-forge nem xml-crypto

> 21/12/2026. Resultado parcial da semana 0 (seção 10 do [plano](plano.md)).

## O que foi feito

- `packages/core/src/cert/`: leitor ASN.1 (DER e BER indefinido), PKCS#12 completo sobre `node:crypto`, RC2 em TS carregado sob demanda, extração de CNPJ/CPF do otherName ICP-Brasil.
- `scripts/gen-fixtures.sh`: CA falsa + e-CNPJ de teste com os campos ICP-Brasil, exportado em 15 variações de `.pfx`.
- 37 testes passando (`pnpm test`); typecheck estrito limpo.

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

## Primeira NFS-e autorizada na produção restrita

Em 21/12/2026, uma DPS v1.02 **montada pelo nosso writer, assinada pelo nosso XMLDSig nativo e enviada com o mTLS do `node:https`** foi autorizada pela SEFIN Nacional (produção restrita, `SefinNacional_1.8.0`): HTTP 201, `cStat 100`, NFS-e v1.02.

| Etapa | Tempo |
|---|---|
| Assinar a DPS (RSA 2048, ~5 KB) | **0,8 ms** |
| Ida e volta à SEFIN (produção restrita) | 0,4 a 1,4 s |

Cenário: exportação de serviço (`cTribNac 010101`, NBS `115022000`, `tribISSQN 3`, `cPaisResult US`, grupo `comExt`) por um prestador do Simples Nacional, com IBS/CBS `CST 410` / `cClassTrib 410004` (imunidade). O script está em `scripts/spike-emitir.ts`.

Conferências independentes antes do envio:

- `xmllint --schema DPS_v1.02.xsd` (XSD oficial da produção restrita, 08/12/2026): válido.
- xml-crypto, a biblioteca usada pelos concorrentes, confere as duas assinaturas.
- Teste automatizado: `xmllint --c14n` do documento gerado é idêntico ao próprio documento, ou seja, o writer já emite C14N.

### Emissão nacional, com IBS/CBS tributado

Em seguida, uma nota nacional serviço `010101` (item 17.02 da LC 116), NBS `115022000`, IBS/CBS `cIndOp 100301` / `CST 000` / `cClassTrib 000001`: **autorizada na primeira tentativa** (HTTP 201, 0,5 s).

A NFS-e devolvida mostra as duas incidências na mesma nota:

| Tributo | Onde incide | Por quê |
|---|---|---|
| ISS | município do prestador | regra geral do item 17.02 |
| IBS/CBS | **município do tomador** | `cIndOp 100301`: domicílio principal do adquirente |

E o cálculo feito pela SEFIN sobre R$ 5,00: CBS 11,20% (R$ 0,56), IBS estadual 0,05% e municipal 0,05% (R$ 0,00 após arredondamento). São alíquotas da produção restrita, não as oficiais.

### O que aprendemos com a SEFIN

| Descoberta | Consequência para o SDK |
|---|---|
| **RSA-SHA1 e RSA-SHA256 aceitas** | SHA-1 como padrão (é o que o Emissor usa); SHA-256 como opção |
| **mTLS funciona sem a cadeia intermediária** no .pfx | Não precisamos embutir nem baixar a cadeia da ICP-Brasil |
| `Signature` sem prefixo `ds:` e na raiz, depois do `infDPS` | É o que o assinador gera; prefixo dá E1228 |
| v1.02: `finNFSe` e `indDest` obrigatórios na `infDPS`; `comExt` sem `vServMoeda` | Leiautes v1.01 e v1.02 precisam de builders separados |
| E0187: `cIndOp` de operação com adquirente exige tomador | Validar antes de enviar, com mensagem clara |
| E0239: com IBS/CBS e incidência no município do tomador, endereço nacional obrigatório | Idem |
| **E0244: o CNPJ do tomador é conferido no cadastro da Receita**, inclusive o município | Testes nacionais exigem um tomador real; o mock precisa simular isso |
| E0202: prestador não pode ser o tomador | Validação local |
| Na exportação, a SEFIN devolve só `totCIBS/vTotNF` e a versão da calculadora (`verCalcIBSCBS 1.7.3`) | O SDK não calcula IBS/CBS; só envia os dados de entrada |

## Falta na S0

1. ~~Testar o leitor com o certificado real~~ feito: abre, 2,3× mais rápido que o node-forge.
2. ~~Verificar o mTLS sem a cadeia intermediária~~ funciona.
3. ~~DPS v1.02 assinada e autorizada na produção restrita~~ feito (exportação, SHA-1 e SHA-256).
4. ~~Emissão nacional na produção restrita~~ feita, com IBS/CBS tributado.
5. Baseline de memória e cold start dos SDKs concorrentes completos.
