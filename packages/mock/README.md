# @nfse-lite/mock

Simulador da **SEFIN Nacional** e do **ADN** da NFS-e Nacional, com mTLS. Use-o em testes, no CI e em benchmark, sem certificado real e sem a variação de rede da produção restrita. Não tem dependências: só o Node (≥ 22). Serve para qualquer cliente, de qualquer linguagem: o pacote não depende do SDK.

Ele imita a API **real**, inclusive onde ela difere do Swagger:

- `idDps` traz o Id da NFS-e;
- `/dps/{42 dígitos}` não leva o prefixo `DPS`;
- a consulta de evento vem em gzip base64 duplo;
- a substituição registra sozinha o `e105102` na nota original;
- no ADN, a distribuição exige `cnpjConsulta`.

> **Ferramenta de teste.** Apresentar um certificado de cliente não autentica ninguém: sem `caClientes` (`--ca-clientes` na CLI), qualquer certificado entra e lê todas as notas e rotas de controle. Rode na sua máquina ou na rede do CI. Não exponha o mock em rede compartilhada nem guarde nele dados reais.

Os comportamentos observados estão em [docs/sefin.md](../../docs/sefin.md) e [docs/adn.md](../../docs/adn.md).

## Em código (Node)

```ts
import { iniciarMock } from '@nfse-lite/mock';
import { criarClienteSefin } from 'nfse-lite/sefin';

const mock = await iniciarMock();
const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita', url: mock.url, ca: mock.ca, assinatura: { raizes: [mock.ca] } });

mock.falhar('POST /nfse', 'reset-depois'); // a próxima emissão é processada e a resposta se perde
mock.regra = (dps) => (dps.includes('<cTribNac>99') ? [{ Codigo: 'E0310', Descricao: '...' }] : undefined);
mock.interceptar = (xml) => xml.replace('<cStat>100', '<cStat>101'); // altera o XML já assinado, como um intermediário na rede
// mock.adulterar / mock.adulterarEvento: a "SEFIN" devolve outro conteúdo, assinado de novo
// mock.notas, mock.distribuidos, mock.chamadas: o estado, para conferir nos testes
mock.limpar();
await mock.fechar();
```

- **TLS:** a CA e o certificado do servidor (EC P-256, para `localhost` e `127.0.0.1`) são gerados na hora, em milissegundos e sem OpenSSL. O cliente confia em `mock.ca`. Para mais nomes, use `iniciarMock({ nomes: ['meu-host'] })`.
- **Assinatura:** a NFS-e e os eventos saem assinados de verdade, como a SEFIN assina: RSA-SHA256, C14N exclusiva e tags autofechadas. A assinatura é de uma AC própria do mock (`mock.caAssinatura`). `mock.ca` traz as duas AC, do TLS e de assinatura, e serve em `ca` e em `assinatura.raizes` do cliente. O CN não imita o da SEFIN: um cliente só aceita o mock se confiar nele explicitamente.
- **Assinatura da DPS e do pedido de evento:** conferida como a SEFIN confere. Sem assinatura, E0717; assinatura que não confere, E0714, com o motivo no `Complemento`. A conferência tem implementação própria (o mock não importa o SDK), com leitor de XML e C14N 1.0 inclusiva e exclusiva, com e sem comentários, comparadas com o `xmllint` nos testes. Então vale para DPS de qualquer cliente: declaração XML, tags autofechadas, CDATA, RSA-SHA1 ou RSA-SHA256. Prefixo de namespace em uso é recusado com E1228, como na SEFIN. Comentário e instrução de processamento também são recusados (E1235), escolha do mock: ficam fora da digest, e assim tudo o que o mock lê da DPS está coberto pela assinatura. A cadeia e o titular do certificado não são conferidos (E0715, E0716 e E0718), porque o certificado de teste não é ICP-Brasil. Para aceitar qualquer coisa, use `iniciarMock({ conferirAssinatura: false })` ou `--sem-conferir-assinatura`.
- **Como a SEFIN real:** a DPS volta embutida com o bloco `Signature` reserializado (tags autofechadas), e a consulta de evento traz o texto com dupla codificação UTF-8 ("SubstituiÃ§Ã£o"), mas a assinatura cobre o texto certo.
- **Certificado de cliente:** é obrigatório (sem ele, 401). Por padrão o mock aceita qualquer um, inclusive o seu A1. Com `caClientes`, só os emitidos por essa CA conectam.
- **Prazos:** a requisição inteira tem que chegar em `prazoMs` (padrão 30 s), e a conexão ociosa cai no dobro disso. O teto é de 256 conexões.
- **Contribuinte:** o mock lê o CNPJ ou CPF do CN no formato ICP-Brasil (`RAZÃO SOCIAL:12345678000195`). A consulta de eventos devolve E2241 para chaves de outro contribuinte.
- **Falhas:**

  | Falha | O que acontece |
  |---|---|
  | `reset-antes` | corta a conexão sem processar |
  | `reset-depois` | processa e corta a conexão |
  | `503` | responde 503 sem processar |
  | `503-depois` | processa e responde 503 |
  | `lento` | processa e demora 1,5 s para responder |
  | `gigante` | responde 2 MB, com Content-Length |
  | `gigante-sem-tamanho` | responde 2 MB, sem Content-Length |

`gerarCertificados(nomes, dias, uso)` também está exportada. Com `uso: 'cliente'`, gera certificados de cliente para testar com `caClientes`.

## Pela linha de comando ou Docker

```sh
npx @nfse-lite/mock --porta 8443 --ca mock-ca.pem   # --ca-clientes ca.pem para aceitar só uma CA; --sem-conferir-assinatura
# ou
docker build -t nfse-lite-mock packages/mock && docker run --rm -p 127.0.0.1:8443:8443 nfse-lite-mock
curl -sk https://localhost:8443/__mock/ca > mock-ca.pem
```

Para programar os cenários, há rotas de controle. Elas exigem certificado de cliente, como as demais, exceto `GET /__mock/ca`:

| Rota | Corpo | Efeito |
|---|---|---|
| `GET /__mock/ca` | | As AC do TLS e de assinatura, em PEM (não exige certificado de cliente) |
| `GET /__mock/estado` | | `{ notas, eventos, distribuidos, chamadas }` |
| `POST /__mock/falhar` | `{ "rota": "POST /nfse", "falhas": ["reset-depois"] }` | Agenda as falhas para as próximas requisições da rota |
| `POST /__mock/rejeitar` | `{ "erros": [{ "Codigo": "E0187", "Descricao": "..." }], "vezes": 1 }` | Recusa as próximas DPS com esses erros |
| `POST /__mock/limpar` | | Volta ao estado inicial |

## Ainda não faz

- **Validar o XML contra o XSD:** a validação no cliente (`nfse-lite/dps`) já cobre o leiaute.
- **Conferir a cadeia e o titular do certificado da DPS** (E0715, E0716 e E0718).

Fora a assinatura, o mock aceita qualquer DPS com `infDPS` e Id. A NFS-e e os eventos que ele devolve seguem a sequência do XSD 1.02, validada nos testes com `xmllint`. A assinatura deles é simplificada: vale para o XML que o próprio mock monta, com a DPS embutida em forma canônica.
