# Cliente do ADN

> S2, 21/12/2026. `nfse-lite/adn`: distribuição de documentos por NSU, eventos de uma NFS-e e parâmetros municipais, só com `node:https`. Só consultas (GET), todas seguras de repetir.

O ADN (Ambiente de Dados Nacional) é onde ficam todas as NFS-e e eventos emitidos. É por ele que o contribuinte recebe as notas em que é **tomador** ou intermediário, além das próprias, e os eventos registrados por terceiros (cancelamento por ofício, manifestação do tomador).

```ts
import { carregarCertificado } from 'nfse-lite/cert';
import { criarClienteAdn } from 'nfse-lite/adn';

const certificado = await carregarCertificado({ arquivo, senha });
const adn = criarClienteAdn({ certificado, ambiente: 'producao' });

// Todos os documentos depois do último NSU processado, lote a lote.
for await (const doc of adn.documentos(ultimoNsuSalvo)) {
  // doc.tipo: 'NFSE' | 'EVENTO' ...; doc.tipoEvento: 'CANCELAMENTO' ...; doc.xml já descompactado
  await processar(doc);
  ultimoNsuSalvo = doc.nsu; // salve a cada documento: é de onde continuar
}

// Parâmetros municipais
const [aliquota] = await adn.parametros.aliquota('3550308', '010101', new Date()); // { aliquota: 2.5, incidencia: 'SIM', ... }
const servicos = await adn.parametros.servicos('3550308', new Date());
const convenio = await adn.parametros.convenio('3550308');
```

## Distribuição por NSU

| Método | Rota | Observação |
|---|---|---|
| `distribuir(nsu, { lote?, cnpj?, cpf? })` | `GET /contribuintes/DFe/{nsu}` | Um lote de documentos **depois** do NSU (exclusive). O fim da fila (404, E2220) é um lote vazio com `fim: true`, não um erro. |
| `documentos(desdeNsu)` | idem, em sequência | Iterador assíncrono que pede lotes até o fim da fila. Para se o ADN devolver um NSU que não avança, para não girar em falso. |
| `primeiroNsu(dia)` | `GET /contribuintes/DFe/PrimeiroNSU/{data}` | Primeiro NSU do dia, ou `null`. Serve para começar a sincronizar a partir de uma data. |
| `eventosDaNfse(chave)` | `GET /contribuintes/NFSe/{chave}/Eventos` | A NFS-e e todos os eventos vinculados. Vazio (404, E2240) se a chave não tiver documentos. |

Um documento com o XML ilegível faz o lote inteiro falhar, com o NSU na mensagem. O cliente não devolve um lote menor em silêncio, porque pular um documento perderia uma nota ou um cancelamento.

O XML de NFS-e e de evento precisa trazer a chave dos metadados, lida pela estrutura (`<NFSe><infNFSe Id="NFS{chave}">`, `<evento><infEvento Id="EVT{chave}{tipo}{seq}">`) e sem comentário, CDATA ou instrução de processamento que esconda outro `Id`. `eventosDaNfse` recusa documento de outra chave. A **assinatura da SEFIN** é conferida em toda NFS-e e todo evento, como no [cliente da SEFIN](sefin.md#assinatura-da-sefin), com a mesma opção `assinatura`. Documento com assinatura que não confere derruba o lote com `ErroAssinatura` e o NSU, em vez de sumir. DPS e pedidos de evento, assinados pelo contribuinte, não são conferidos.

Só "nada localizado" vira lista vazia: E2220/E2230 na distribuição, E2240 nos eventos. O E2241 (chave de outro contribuinte) também é 404, mas vira `ErroSefin`, como o 404 sem corpo de uma rota inexistente.

Falhas de comunicação e respostas 5xx são repetidas (`tentativas`, padrão 3). Rejeições viram `ErroSefin` com `operacao` `'distribuição'`, e `explicarErros` encontra os códigos E22xx do ADN no catálogo.

## Parâmetros municipais

| Método | Rota |
|---|---|
| `parametros.convenio(municipio)` | `GET /parametrizacao/{municipio}/convenio` |
| `parametros.aliquota(municipio, servico, competencia)` | `GET /parametrizacao/{municipio}/{servico}/{competencia}/aliquota` |
| `parametros.historicoAliquotas(municipio, servico)` | `GET /parametrizacao/{municipio}/{servico}/historicoaliquotas` |
| `parametros.servicos(municipio, competencia)` | `GET /parametrizacao/{municipio}/{competencia}/servicos` |
| `parametros.retencoes(municipio, competencia)` | `GET /parametrizacao/{municipio}/{competencia}/retencoes` |
| `parametros.regimesEspeciais(municipio, servico, competencia)` | `GET /parametrizacao/{municipio}/{servico}/{competencia}/regimes_especiais` |
| `parametros.beneficio(municipio, numero, competencia)` | `GET /parametrizacao/{municipio}/{numero}/{competencia}/beneficio` |

O município é o código IBGE de 7 dígitos e o número do benefício tem 11 dígitos. A competência aceita `Date` ou `AAAA-MM-DD` (de uma `Date`, vale o dia no horário de Brasília). Não parametrizado (404 com `mensagem`) vira `null` ou lista vazia. As rotas de alteração (POST) são para os municípios e ficam fora do SDK.

## A API real difere do Swagger

Comportamentos observados em 21/12/2026, na produção restrita e na produção (parametrização). O cliente segue a API real, e o simulador (`@nfse-lite/mock`) a imita.

| Ponto | Swagger | Real |
|---|---|---|
| `cnpjConsulta` em `GET /DFe/{nsu}` | Opcional: sem ele, "são retornados os documentos do contribuinte identificado pelo certificado". | **Obrigatório**: sem ele, 400 com `StatusProcessamento: REJEICAO` e `Erros` **vazio**, para qualquer NSU. O cliente manda o CNPJ do certificado (ou o CPF, num e-CPF). `PrimeiroNSU` aceita sem ele. |
| Código do serviço na parametrização | "Código do serviço" (texto livre) | Só no formato `01.01.01.000` (cTribNac com pontos e o código municipal). Com `010101` ou `010101000`, 400 "O código do serviço deve ser composto por nove dígitos". O cliente aceita os três formatos e converte (`codigoServico`). |
| Erros da parametrização | `ResultadoConsulta*` | Sem código: só o texto em `mensagem`, que o `ErroSefin` repassa. |
| Número do benefício | texto | 11 dígitos ("O número do benefício deve ser composto por 11 dígitos"). |
| 404 | "nenhum documento localizado" | Dois tipos: o da API, com corpo (`StatusProcessamento` ou `mensagem`), e o de rota inexistente, **sem corpo**. O cliente só trata o primeiro como "não encontrado"; o segundo é `ErroSefin`, para uma url errada não parecer fila vazia. |
| `ArquivoXml` | gzip em base64 | gzip em base64 simples, ao contrário da consulta de evento da SEFIN (base64 duplo). O `descompactar` aceita os dois. |
| `DataHoraGeracao` | `date-time` | Hora local sem fuso (`2026-12-21T18:27:16.387`). O cliente repassa o texto como veio. |

Na produção restrita, a distribuição atrasa: notas emitidas às 19h34 de 21/12 ainda não estavam no ADN um minuto depois. Na produção restrita, um lote com 14 documentos levou ~100 a 300 ms, o fim da fila ~35 ms e cada consulta de parametrização de 25 a 50 ms (a lista de serviços, com ~340 itens, de 300 a 500 ms).

## Testes

`packages/core/test/adn.test.ts`, contra o [`@nfse-lite/mock`](../packages/mock/README.md), que coloca cada nota e evento recebidos na fila de distribuição:

- lote, fim da fila, `lote=false`, iterador lote a lote, NSU que não avança;
- filtros de inscrição, rejeição sem inscrição, catálogo E22xx;
- XML corrompido no lote, repetição em falha de rede, limite de tamanho;
- parametrização e conversão do código de serviço.

O roteiro local `scripts/spike-adn.ts` exercita o cliente na produção restrita com o certificado do `.env.local` e imprime só contagens, tipos e tempos.
