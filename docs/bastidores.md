# Bastidores: certificado A1 sem node-forge e a primeira NFS-e

> Semana 0 do projeto, em 21/12/2026. Antes de escrever o SDK, era preciso provar duas coisas: que dá para ler o certificado A1 e assinar a DPS só com o que vem no Node, e que a SEFIN aceita o resultado.

## Ler o certificado A1 sem dependências

O módulo `nfse-lite/cert` tem:
- um leitor ASN.1, de DER e de BER com comprimento indefinido;
- o PKCS#12 completo sobre `node:crypto`;
- o RC2 em TypeScript, carregado sob demanda;
- a extração do CNPJ e do CPF dos campos ICP-Brasil (otherName).

Os testes usam uma AC falsa e um e-CNPJ de teste com os campos ICP-Brasil, exportado em 15 variações de `.pfx` (`scripts/gen-fixtures.sh`):

| Variação | Cifra dos certificados | Cifra da chave | MAC |
|---|---|---|---|
| moderno (OpenSSL 3) | PBES2 AES-256, PRF SHA-256 | idem | SHA-256 |
| legado (`-legacy`, Windows antigo) | **RC2-40** | 3DES | SHA-1 |
| rc2-128 | RC2-128 | RC2-128 | SHA-1 |
| 3des, 3des-2chaves, aes128-sha1 | ... | ... | SHA-1 |
| sem MAC, MAC SHA-512, sem cifra, sem cadeia | ... | ... | ... |
| senha vazia, senha com acentos (moderno e legado) | ... | ... | ... |

O RC2 também confere com os 7 vetores de teste da RFC 2268.

## Contra o node-forge

Mesmo Mac (Node 24.21), mesmo `.pfx`, 200 leituras seguidas, mediana de 3 rodadas. Os dois lados terminam com a chave e os certificados em PEM, que é o que os SDKs entregam ao TLS. O Node vazio ocupa 41,8 MB de RSS.

| Arquivo | Métrica | nfse-lite | node-forge | Diferença |
|---|---|---|---|---|
| moderno (AES-256) | tempo por leitura | **0,93 ms** | 13,6 ms | **14,6× mais rápido** |
| | RSS a mais depois de 200 leituras | **10,9 MB** | 73,8 MB | **6,8× menos** |
| legado (RC2-40 + 3DES) | tempo por leitura | **3,2 ms** | 7,4 ms | **2,3× mais rápido** |
| | RSS a mais depois de 200 leituras | **13,0 MB** | 72,7 MB | **5,6× menos** |
| ambos | tempo de `import` | **~2,5 ms** | ~9,5 ms | ~3,8× |
| ambos | tamanho em disco | **60 KB** (`dist/cert`, com `.d.ts`) | 1,8 MB | 30× |

É um micro-benchmark de uma peça só, numa máquina. O [benchmark](../packages/bench/README.md) do projeto compara os SDKs inteiros, cada um isolado.

### Com um e-CNPJ de verdade

Um e-CNPJ A1 recente, de uma AC da ICP-Brasil, pelo mesmo método:

| Métrica | nfse-lite | node-forge | Diferença |
|---|---|---|---|
| tempo por leitura | **1,73 ms** | 3,97 ms | **2,3× mais rápido** |
| RSS a mais depois de 200 leituras | **6,5 MB** | 39,7 MB | **6,1× menos** |
| RSS total do processo | **64 MB** | 102 MB | |

**Mesmo recente, ele usa RC2-40** nos certificados e 3DES na chave, o formato legado que muitas ferramentas de exportação de A1 ainda geram. O Node sozinho não o abre: `tls.createSecureContext({ pfx })` falha com `ERR_CRYPTO_UNSUPPORTED_OPERATION: Unsupported PKCS12 PFX data`. É por isso que os outros SDKs dependem do node-forge, e por isso o RC2 em TypeScript é necessário, e não um detalhe.

Outras observações:

- No e-CNPJ, o CPF do responsável fica no otherName `2.16.76.1.3.4`, e não no `2.16.76.1.3.1` do e-CPF. O leitor expõe os dois separados: `cpf` e `cpfResponsavel`.
- O arquivo não traz a cadeia de certificados, e o mTLS da SEFIN funciona sem ela.

## A primeira NFS-e na produção restrita

Em 21/12/2026, uma DPS v1.02 **montada pelo writer do SDK, assinada pelo XMLDSig nativo e enviada com o mTLS do `node:https`** foi autorizada pela SEFIN Nacional na produção restrita (`SefinNacional_1.8.0`): HTTP 201 e NFS-e v1.02.

| Etapa | Tempo |
|---|---|
| Assinar a DPS (RSA 2048, ~5 KB) | **0,8 ms** |
| Ida e volta à SEFIN (produção restrita) | 0,4 a 1,4 s |

A primeira foi uma exportação de serviço, com o grupo IBS/CBS em imunidade. Antes do envio, três conferências independentes:

- `xmllint --schema DPS_v1.02.xsd`, com o XSD oficial da produção restrita: válido.
- O xml-crypto, a biblioteca que os outros SDKs usam, confere as duas assinaturas.
- O `xmllint --c14n` do documento gerado é idêntico ao próprio documento: o writer já escreve em forma canônica, então assinar é só calcular o hash e chamar `crypto.sign`.

Em seguida veio uma nota nacional com IBS/CBS tributado, também autorizada na primeira tentativa. A NFS-e devolvida mostra as duas incidências na mesma nota: o ISS no município do prestador e o IBS/CBS no município do tomador, que é o destino da operação. A SEFIN calcula o IBS e a CBS sobre os dados enviados, com as alíquotas de teste da produção restrita.

## O que a SEFIN ensinou

| Descoberta | Consequência para o SDK |
|---|---|
| RSA-SHA1 e RSA-SHA256 são aceitas | SHA-256 como padrão; SHA-1, que o Emissor oficial usa, só como opção explícita |
| O mTLS funciona sem a cadeia intermediária | O SDK não embute nem baixa a cadeia para o TLS |
| `Signature` sem prefixo `ds:`, na raiz, depois da `infDPS` | É o que o assinador gera; com prefixo, a SEFIN recusa (E1228) |
| Na v1.02, `finNFSe` e `indDest` são obrigatórios, e o `comExt` não tem `vServMoeda` | Um tipo por leiaute, gerado do XSD de cada versão |
| E0187: operação com adquirente exige tomador; E0239: IBS/CBS no município do tomador exige o endereço dele | O [montador de DPS](montar.md) confere antes de enviar |
| E0244: o CNPJ do tomador é conferido no cadastro da Receita, inclusive o município | O [simulador](../packages/mock/README.md) não imita esse cadastro: essa recusa só aparece na SEFIN |
| E0202: prestador e tomador não podem ser o mesmo | Conferido no montador |
| Na exportação, a SEFIN devolve só o total e a versão da calculadora do IBS/CBS | O SDK não calcula tributos: envia os dados e confere a resposta |

O que veio depois (emissão idempotente, eventos, assinatura da SEFIN conferida, ADN, regras do IBS/CBS) está na [referência da SEFIN](sefin.md) e nos demais documentos.
