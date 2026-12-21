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

`consultarEvento` confere o Id do evento contra a chave, o tipo e a sequência pedidos.

A conferência é **estrutural**, não autenticação: um evento montado com Id válido e o pedido genuíno dentro passaria. Verificar a assinatura da SEFIN no evento e na NFS-e exige canonicalizar o XML recebido (a SEFIN não o devolve em C14N) e está no plano. Até lá, a origem vem do TLS com o endereço oficial. Quem configura `url` para outro destino assume essa confiança.

O campo `resposta` de um `ErroSefin` é o corpo bruto e pode conter XML de nota ou evento. Para log, use `operacao`, `status` e `erros`.

## Conferência da resposta

Toda NFS-e devolvida (emissão, recuperação) passa pela mesma conferência, antes de chegar a quem chamou:

- a chave tem o formato do leiaute e é a do `Id` de `<NFSe><infNFSe Id="NFS{chave}">`, lido pela estrutura (raiz e primeiro filho, atributo a atributo), não por busca solta;
- o XML não tem comentário, CDATA, DOCTYPE nem instrução de processamento além da declaração, então nenhuma `infDPS` ou `Id` fica escondido;
- há uma só `infDPS`, idêntica à enviada, com o mesmo `SignatureValue`.

Não é prova criptográfica de que a SEFIN emitiu a nota (isso exige verificar a assinatura da NFS-e, no plano). Protege contra resposta trocada, corrompida ou montada para enganar a comparação.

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
| `xDesc` do `e105102` gerado pela SEFIN | "Cancelamento de NFS-e por Substituição" | UTF-8 duplicado: "SubstituiÃ§Ã£o". O cliente repassa o XML como veio. |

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
