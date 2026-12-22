# Cliente da SEFIN Nacional

> S1, 21/12/2026. `nfse-lite/sefin`: emissão idempotente, consultas e eventos, só com `node:https`.

```ts
import { carregarCertificado } from 'nfse-lite/cert';
import { gerarDps } from 'nfse-lite/dps';
import { criarClienteSefin } from 'nfse-lite/sefin';

const certificado = await carregarCertificado({ arquivo, senha });
const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita' });
const nota = await sefin.emitir(await gerarDps('1.02', infDPS, { certificado }));
// nota.chaveAcesso, nota.nfseXml, nota.recuperada
```

## Emissão idempotente

O pior erro de um emissor é a resposta da SEFIN se perder (prazo, conexão caída, 502 do balanceador) depois de a nota ter sido gerada. Quem simplesmente repete o envio recebe uma rejeição. Quem desiste fica sem a nota.

O `emitir` trata cada caso:

| Situação | O que o cliente faz |
|---|---|
| Falha antes de o pedido sair (DNS, conexão recusada, TLS) | Reenvia, porque é seguro. |
| Falha depois de o pedido sair, ou HTTP 5xx | Consulta `GET /dps/{id}` antes de reenviar. Se a nota existe, devolve com `recuperada: true`. Se a consulta também falha, tenta de novo, sem reenviar às cegas. |
| Rejeição E0014 (série e número já usados) | Recupera a nota existente, mas só se ela foi gerada **a partir desta mesma DPS**. A NFS-e traz a DPS assinada dentro, e o cliente compara a `infDPS` byte a byte e o `SignatureValue`. Se a DPS for outra, lança `ErroSefin` (409), em vez de devolver a nota alheia. |
| Rejeição de regra | `ErroSefin` com os códigos (`erro.tem('E0187')`), sem repetir. |
| Tentativas esgotadas | `ErroComunicacao`. O campo `enviado` diz se a DPS pode ter sido processada. |

As conexões são reaproveitadas (keep-alive). O handshake TLS com troca de certificado acontece uma vez, não a cada chamada. Na produção restrita, a emissão levou de 280 a 680 ms e cada consulta de 30 a 50 ms.

## Substituição

No Sistema Nacional, substituir uma nota é emitir outra, com o grupo `subst` na DPS. A SEFIN gera a substituta e registra **sozinha** o evento de cancelamento por substituição (`e105102`) na original, apontando para a nova chave. O emissor não manda evento nenhum.

```ts
const xml = await gerarDps('1.02', { ...infDPS, Id, nDPS, subst: { chSubstda: original, cMotivo: '99', xMotivo: 'Valor corrigido.' } }, { certificado });
const nova = await sefin.substituir(xml);
// nova.chaveAcesso, nova.substituida (= original), nova.evento (o e105102, já conferido)
```

`substituir` é `emitir` (com a mesma idempotência) mais a conferência do `e105102`: ele precisa estar na original e apontar para esta nota (`chSubstituta`). Se ainda não aparecer na consulta, `evento` vem `null`. Na produção restrita, ele apareceu na hora.

Comportamento real (produção restrita, 21/12/2026):

| Caso | Resposta |
|---|---|
| Substituta aceita | 201; o `e105102` já está na original (`GET /nfse/{original}/eventos/105102/1`) |
| Reenvio da mesma substituta | E0014, recuperada como em `emitir` |
| Segunda substituição da mesma original | E0046 ("Uma NFS-e cancelada não pode ser substituída") |
| Original inexistente | E0044 |

Os campos que não podem mudar na substituta (competência, tomador, serviço, valores, conforme o caso) estão nos códigos E0059 a E0064 do catálogo.

## Eventos

`registrarEvento` confere o evento devolvido: o Id é `EVT{chave}{tipo}{seq}`, e o evento contém o pedido enviado, com a `infPedReg` idêntica e o mesmo `SignatureValue` (a SEFIN real embute o pedido assim). Também é idempotente: se a resposta se perder, ou se a SEFIN recusar porque o evento já existe (E0840), o cliente consulta e devolve o evento registrado com `recuperado: true`, mas só se ele contém **este** pedido. Um cancelamento já feito com outro pedido continua sendo recusa.

`consultarEvento` confere o Id do evento contra a chave, o tipo e a sequência pedidos. Os dois conferem também a assinatura da SEFIN no evento (veja [Assinatura da SEFIN](#assinatura-da-sefin)).

O campo `resposta` de um `ErroSefin` é o corpo bruto e pode conter XML de nota ou evento. Para log, use `operacao`, `status` e `erros`.

## Conferência da resposta

Toda NFS-e devolvida (emissão, recuperação) passa pela mesma conferência, antes de chegar a quem chamou. Na consulta (`consultarNfse`), a chave do `Id` tem de ser a pedida:

- a chave tem o formato do leiaute e é a do `Id` de `<NFSe><infNFSe Id="NFS{chave}">`, lido pela estrutura (raiz e primeiro filho, atributo a atributo), não por busca solta;
- o XML não tem comentário, CDATA, DOCTYPE nem instrução de processamento além da declaração, então nenhuma `infDPS` ou `Id` fica escondido;
- há uma só `infDPS`, idêntica à enviada, com o mesmo `SignatureValue`.

Isso protege contra resposta trocada ou montada para enganar a comparação. Que foi a SEFIN quem emitiu a nota, diz a assinatura, conferida em seguida.

## Assinatura da SEFIN

A SEFIN assina a NFS-e (`infNFSe`) e cada evento (`infEvento`). O cliente confere essa assinatura em toda NFS-e e todo evento que devolve: emissão, recuperação, consultas e registro de eventos. Por padrão:

- **Estrutura estrita**, para não abrir brecha de *signature wrapping*. A raiz tem só o `inf*` e a `Signature`, nessa ordem. A `Reference` única aponta para o `Id` desse `inf*`, e as transformações são as da SEFIN. Assim, tudo o que o documento diz está dentro do que foi assinado.
- **Criptografia:** o digest SHA-256 do elemento na forma canônica e a assinatura RSA-SHA256 (chave de 2048 bits ou mais) do `SignedInfo`. Como a SEFIN não devolve o XML em forma canônica (tags autofechadas, atributos fora de ordem, namespace redeclarado), o cliente lê o XML e o canonicaliza (C14N 1.0, inclusiva ou exclusiva, conferida contra o `xmllint` nos testes).
- **Cadeia ICP-Brasil:** o certificado tem de chegar à raiz ICP-Brasil v5 pelas AC da SERPRO embutidas no SDK. O titular tem de ser ICP-Brasil, com CN no domínio `nfse.gov.br` (na produção restrita, `APP10449.PRODUCAORESTRITA.NFSE.GOV.BR`). A revogação não é consultada por padrão (veja abaixo).
- **Validade dos certificados:**
  - nas respostas da emissão e do registro de evento, que são documentos novos, é avaliada agora;
  - nas consultas e no ADN, por padrão, é avaliada na data do processamento (`dhProc`), para que notas antigas, assinadas com um certificado já vencido, continuem valendo. Essa data é declarada pelo próprio documento: ela não protege contra uma chave da SEFIN vazada depois de vencida. Com `assinatura: { validade: 'agora' }`, tudo é avaliado na data atual, e um documento assinado com certificado vencido é recusado.

A dupla codificação UTF-8 da consulta de eventos só é desfeita quando a assinatura confirma: o cliente confere o XML como veio e, se não conferir, a versão consertada.

Falha vira `ErroAssinatura`, uma subclasse de `ErroComunicacao`, com o `motivo`. Na emissão e no registro de evento, `enviado` é `true`: a nota ou o evento provavelmente existe. Consulte com `consultarDps` antes de repetir, nunca emita outra DPS no lugar.

```ts
criarClienteSefin({ certificado, ambiente: 'producao' }); // padrão: ICP-Brasil
criarClienteSefin({ certificado, ambiente: 'producao', assinatura: { intermediarias: [novaAcPem] } }); // a SEFIN trocou de AC
criarClienteSefin({ certificado, ambiente: 'producaoRestrita', url: mock.url, ca: mock.ca, assinatura: { raizes: [mock.ca] } }); // simulador
criarClienteSefin({ certificado, ambiente: 'producaoRestrita', assinatura: false }); // desligada: só em teste controlado
```

### Revogação (opcional)

Com `assinatura: { revogacao: true }`, o cliente também confere se algum certificado da cadeia (o da SEFIN e o das AC intermediárias) foi revogado, nos endereços que o próprio certificado indica:

- **LCR primeiro, OCSP de reserva.** A LCR é uma só por AC, então o cache serve a todos os certificados dela. Em 22/12/2026, as três LCR da cadeia da SEFIN somavam cerca de 13 KB, e o OCSP do SERPRO respondia `unauthorized` a qualquer pedido, inclusive do OpenSSL.
- **Conferida de verdade:** a assinatura da LCR ou da resposta OCSP tem de ser da AC que emitiu o certificado, ou de um respondedor que ela autorizou (`OCSPSigning`). O pedido OCSP leva um nonce. Resposta que traz nonce tem de trazer o do pedido. Resposta sem nonce (a de quem pré-assina) só vale com até 24 horas, contra repetição. A busca não segue redirecionamento. Fica de fora o que essa cadeia não usa: LCR delta, LCR indireta e pontos de distribuição parciais. LCR com extensão crítica desconhecida é recusada.
- **Cache** até a próxima atualização declarada (`nextUpdate`), no máximo 24 horas. Falha não fica no cache.
- **Falha fechada:** sem uma resposta válida de nenhuma fonte, ou com o certificado revogado antes da data avaliada (a mesma da validade: agora ou o `dhProc`), a conferência falha com `ErroAssinatura`. Ligar a revogação faz cada emissão depender também do repositório do SERPRO.
- **Sob demanda:** o código (cerca de 6 KB gzip) só é carregado quando a opção está ligada e fica fora do orçamento do caminho de emissão.

```ts
criarClienteSefin({ certificado, ambiente: 'producao', assinatura: { revogacao: true } });
criarClienteSefin({ certificado, ambiente: 'producao', assinatura: { revogacao: { fontes: ['lcr'], timeoutMs: 3000 } } });
// Proxy ou cache próprio: `buscar` recebe a URL e, no OCSP, o corpo do POST.
criarClienteSefin({ certificado, ambiente: 'producao', assinatura: { revogacao: { buscar: (url, pedido) => meuFetch(url, pedido) } } });
```

O risco que ela cobre é pequeno, porque exige a chave da SEFIN vazada e alguém no meio do TLS. Por isso vem desligada.

Com `assinatura: false`, o cliente não confere nada: uma nota ou evento falso que chegue por um TLS comprometido, ou por uma `url`/`ca` mal configurada, é aceito. Não desligue em produção.

As AC embutidas vencem em 2029. Na produção restrita, as assinaturas reais de 22 NFS-e e 11 eventos conferem (`test/assinatura.test.ts`, que roda localmente sobre o `spike-out/`).

## A API real difere do Swagger

Comportamentos observados na produção restrita (versão `SefinNacional_1.8.0`) em 21/12/2026. O cliente trata as duas formas, e o simulador (`@nfse-lite/mock`) imita a real.

| Ponto | Swagger | Real |
|---|---|---|
| Campo `idDps` no 201 do `POST /nfse` | Id da DPS | Id da **NFS-e** (`NFS…`) |
| `GET`/`HEAD /dps/{id}` | `id` da DPS | Só os **42 dígitos**, sem o prefixo `DPS`. Com o prefixo: E2400 "O ID da DPS deve conter 42 números". |
| `GET /nfse/{chave}/eventos/{tipo}/{seq}` | `{ eventoXmlGZipB64 }` | `{ eventos: [{ chaveAcesso, tipoEvento, numeroPedidoRegistroEvento, dataHoraRecebimento, arquivoXml }] }`, com o gzip em **base64 duas vezes** (`SDRzSUFB…` é o base64 de `H4sIAA…`) |
| 404 da consulta de evento | `ResponseErro` | Sem `erro`: só os dados de processamento |
| Mensagens de erro | `codigo`, `descricao` | `Codigo`, `Descricao` (com maiúscula), às vezes `erro` no singular |
| `GET /nfse/{chave}/eventos` | Não documentado | 405 |
| Pedido de evento repetido | Não documentado | 400, `erro: [{ codigo: 'E0840', ... }]` (lista, chaves minúsculas) |
| Texto do evento na consulta (`xDesc` do `e105102`) | "Cancelamento de NFS-e por Substituição" | UTF-8 duplicado: "SubstituiÃ§Ã£o", mas a assinatura cobre o texto certo. O cliente desfaz a dupla codificação, só quando os bytes formam UTF-8 válido, e a assinatura confirma o resultado. |
| C14N da assinatura da SEFIN | — | Exclusiva "com comentários" (`xml-exc-c14n#WithComments`), RSA-SHA256, tags autofechadas no XML devolvido. |

## Testes

- `test/sefin.test.ts` roda contra o [`@nfse-lite/mock`](../packages/mock/README.md), um servidor HTTPS com mTLS. Nos testes, ele só aceita certificado de cliente da AC falsa das fixtures. Ele guarda as notas em memória e injeta falhas:
  - conexão cortada antes ou depois de processar;
  - 503 antes ou depois de processar;
  - resposta lenta.
- Ciclo real na produção restrita, só local, que roda emissão, reenvio da mesma DPS, `HEAD` e `GET /dps`, consulta da NFS-e, cancelamento e consulta do evento:

  ```bash
  node scripts/spike-emitir.ts --enviar --ciclo        # inclui o reenvio do mesmo pedido de cancelamento
  node scripts/spike-emitir.ts --enviar --substituir   # substituta, e105102, reenvio, segunda substituição
  ```
