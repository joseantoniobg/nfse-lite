# Leiaute: tipos e validação gerados dos XSDs oficiais

> S1, 21/12/2026. Como o nfse-lite transforma os XSDs da NFS-e Nacional em tipos TS e num validador sem dependências.

## Como funciona

```
spec/xsd/1.01, spec/xsd/1.02          (XSDs oficiais, copiados sem edição)
        │  pnpm codegen  (tools/xsd-codegen: parser XML e modelo de XSD próprios)
        ▼
packages/core/src/schema/generated/
  v1_0X.schema.ts   descritor usado em runtime, em JSON comprimido (Brotli, base64): ~7 KB
  v1_0X.schema.json o mesmo descritor legível, só para revisão (fora do pacote)
  v1_0X.types.ts    tipos TS com a documentação oficial em JSDoc (custo zero em runtime)
        │
        ▼
schema/serialize.ts  objeto -> XML canônico (C14N), em ordem de schema, validado
dps/index.ts         gerarDps('1.02', infDPS, { certificado }) -> DPS assinada
```

- **Tipos:** cada campo traz a descrição do XSD no editor. Escolhas viram uniões exclusivas: o tomador aceita exatamente um entre `CNPJ`, `CPF`, `NIF` e `cNaoNIF`, e o compilador recusa dois.
- **Validação:** obrigatoriedade, escolhas, quantidade, enumeração, padrão e tamanho. Todos os erros saem de uma vez, com o caminho (`infDPS.toma.end.xLgr`) e sugestão para nome trocado ("você quis dizer `CNPJ`?").
- **Gerador estrito:** qualquer construção de XSD fora do subconjunto conhecido faz a geração falhar, em vez de gerar um validador errado. No CI, `node tools/xsd-codegen/index.ts --conferir` precisa reproduzir o código versionado: os tipos e o JSON legível byte a byte, e o descritor comprimido pelo conteúdo (o Brotli pode gerar bytes diferentes entre versões do Node).

## Conformidade com o libxml2

O teste `schema.test.ts` pega uma DPS válida de cada versão, gera mais de 300 mutações (campo removido, texto de 2.001 caracteres, `0`, `-1`, espaço no início, caractere fora do Latin-1, `^1$`, valor duplicado, duas opções de uma escolha...) e exige que o nosso veredito seja **idêntico** ao do `xmllint --schema` em todas. Resultado: zero divergências nas versões 1.01 e 1.02.

## Achado: um padrão do XSD v1.01 que recusa qualquer série

Na v1.01, a série da DPS (`TSSerieDPS`) tem o padrão `^0{0,4}\d{1,5}$`. Em XSD, `^` e `$` **não são âncoras**: são caracteres literais (todo padrão já é ancorado). Lido pela especificação, como faz o libxml2, esse padrão só aceita textos como `^900$`:

```
900    -> fails to validate
^900$  -> validates
```

A SEFIN aceita `900` na v1.01 (é o que os emissores em produção enviam), ou seja, trata `^` e `$` como âncoras. O gerador aplica essa correção, e só ela, registrada em `tools/xsd-codegen/quirks.ts` e impressa a cada `pnpm codegen`. A v1.02 já usa `[0-9]{1,4}|[0-8][0-9]{4}`.

Outro detalhe: vários campos de texto têm a faixa `!-ÿ` (Latin-1), mas na v1.02 a descrição do serviço (`TSDesc2000`) aceita qualquer caractere, porque o padrão inclui `\s\S`. Logradouro, bairro, complemento, e-mail e outros continuam restritos ao Latin-1, e o validador avisa qual caractere está fora.

## Tamanho (dist, 21/12/2026, depois de S2)

| Parte | Bytes |
|---|---|
| JS de runtime (cert, dps, sefin, adn, erros), sem o catálogo | 102 KB |
| Catálogo de erros, carregado sob demanda | 40 KB |
| Caminho de emissão (certificado, DPS, assinatura, um leiaute, cliente SEFIN), gzip | **27 KB** |
| Tipos `.d.ts` (223 KB são os tipos gerados com a documentação das duas versões) | 302 KB |
| Total instalado | 447 KB |

Os descritores de leiaute vão comprimidos (Brotli): de ~30 KB para ~7 KB cada, ao custo de ~0,1 ms na primeira emissão do processo. No caminho de emissão em gzip a diferença é pequena (o gzip já comprimia o JSON); ela aparece no tamanho instalado e no orçamento de runtime.

O total passa da meta de 300 KB do plano por causa da documentação nos tipos. O runtime está abaixo da meta de 50 KB gzip.

## Validado na SEFIN

As DPS do spike agora são objetos tipados passados a `gerarDps`. Exportação e nota nacional foram autorizadas na produção restrita em 21/12/2026 com o XML gerado pelo serializador.
