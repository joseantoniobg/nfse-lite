# @nfse-lite/mcp

Servidor [MCP](https://modelcontextprotocol.io) da **NFS-e Nacional** para agentes de IA (Claude, Cursor, VS Code e qualquer cliente MCP). Com ele o agente consulta notas e eventos na SEFIN Nacional e no ADN, explica códigos de rejeição pelo catálogo oficial, confere os dados de uma DPS antes da emissão e diz quando o grupo IBS/CBS da reforma tributária é obrigatório, citando a norma.

- **Só leitura.** Não emite, não cancela e não substitui nota. Contra a SEFIN e o ADN ele só faz `GET`.
- **Sem dependências.** Só o Node (≥ 22). O pacote traz o [nfse-lite](../../README.md) embutido e não instala mais nada.
- **Funciona sem certificado.** Quatro ferramentas são locais. As consultas pedem o certificado A1 do contribuinte.
- **Respostas conferidas.** Toda NFS-e e todo evento têm a assinatura da SEFIN conferida até a raiz ICP-Brasil antes de chegar ao agente.

## Instalação

O cliente MCP inicia o servidor por `npx`. Sem certificado, já respondem as ferramentas locais:

```bash
claude mcp add nfse -- npx -y @nfse-lite/mcp
```

Com o certificado A1, para as consultas:

```bash
claude mcp add nfse \
  --env NFSE_CERT_ARQUIVO=/caminho/para/certificado.pfx \
  --env NFSE_CERT_SENHA='senha-do-certificado' \
  -- npx -y @nfse-lite/mcp
```

Nos clientes configurados por JSON (Claude Desktop, Cursor, VS Code):

```json
{
  "mcpServers": {
    "nfse": {
      "command": "npx",
      "args": ["-y", "@nfse-lite/mcp"],
      "env": {
        "NFSE_CERT_ARQUIVO": "/caminho/para/certificado.pfx",
        "NFSE_CERT_SENHA": "senha-do-certificado"
      }
    }
  }
}
```

Depois é só perguntar: "o que é o erro E0855?", "essa nota de locação em janeiro de 2027 precisa de IBS/CBS?", "a nota de chave 3550… foi cancelada?", "quais notas recebi desde ontem?".

## Ferramentas

| Ferramenta | O que faz | Certificado |
|---|---|---|
| `situacao` | Ambiente, titular (com o número mascarado) e validade do certificado, versão da regra do IBS/CBS | não |
| `explicar_erro` | Explica códigos de rejeição (E0014, E0855, E2220...): mensagem, regra de negócio e campos da DPS, pelo [catálogo oficial](../../docs/erros.md) | não |
| `exige_ibscbs` | Diz se a DPS precisa do grupo IBS/CBS numa competência, desde quando, por qual hipótese e com base em qual [norma](../../docs/regras.md) | não |
| `montar_dps` | Monta a DPS 1.02 a partir dos dados de negócio e confere o [leiaute](../../docs/leiaute.md) e as [regras da SEFIN](../../docs/montar.md) que dá para conferir antes de enviar. Não assina nem envia | não |
| `consultar_nfse` | Busca a NFS-e pela chave de acesso e diz se está cancelada | sim |
| `consultar_dps` | Diz se uma DPS já virou NFS-e (útil depois de uma emissão sem resposta) e confere o vínculo na nota assinada | sim |
| `listar_eventos_nfse` | A nota e os eventos vinculados a ela no ADN | sim |
| `listar_documentos` | Notas emitidas e recebidas e seus eventos, pela [distribuição do ADN](../../docs/adn.md), por NSU ou por dia | sim |
| `parametros_municipais` | Convênio, alíquotas, serviços, retenções, regimes especiais e benefícios de um município | sim |

As ferramentas sempre aparecem na lista. Sem certificado, as de consulta respondem com a orientação de como configurá-lo.

O XML das notas volta sem os blocos `Signature` (certificado e assinatura em base64, cerca de metade do tamanho), porque o servidor já conferiu a assinatura. `consultar_nfse` aceita `xmlCompleto: true` para o documento como a SEFIN entregou.

## Configuração

Tudo por variável de ambiente, definida na configuração do cliente MCP. Nenhuma ferramenta recebe caminho de arquivo, senha ou endereço: o agente não escolhe o certificado nem o servidor consultado.

| Variável | Valor |
|---|---|
| `NFSE_CERT_ARQUIVO` | Caminho do certificado A1 (`.pfx` ou `.p12`) |
| `NFSE_CERT_SENHA` | Senha do certificado |
| `NFSE_AMBIENTE` | `producao` (padrão) ou `producaoRestrita` |
| `NFSE_SIMULADOR_URL` | Endereço `https://` de um [@nfse-lite/mock](../mock/README.md), no lugar da SEFIN e do ADN |
| `NFSE_SIMULADOR_CA` | Arquivo PEM com as AC do simulador (`GET /__mock/ca`) |

O certificado só é aberto na primeira consulta. Se o arquivo ou a senha estiverem errados, a ferramenta responde com o motivo e tenta de novo na chamada seguinte, sem reiniciar o servidor.

### Testar sem certificado real

Com o simulador rodando (`npx @nfse-lite/mock`), aponte o servidor para ele com `NFSE_SIMULADOR_URL` e `NFSE_SIMULADOR_CA` e use qualquer certificado de teste. O ambiente aparece como `simulador` em todas as respostas.

## Segurança e privacidade

- **O agente não vê o certificado nem a senha.** Eles ficam no processo do servidor, na sua máquina. A senha nunca vai para o log nem para as respostas.
- **A senha fica na configuração do cliente MCP**, em texto puro, como qualquer variável de ambiente de servidor MCP. Proteja esse arquivo como protege o `.pfx`.
- **O que as consultas devolvem vai para o modelo.** O XML de uma NFS-e traz nome, CNPJ ou CPF, endereço e valores do prestador e do tomador. Ao usar as ferramentas de consulta, esses dados seguem para o provedor do modelo de IA do seu cliente. Avalie isso frente à LGPD e ao contrato com esse provedor.
- **Texto de terceiros é dado, não instrução.** A descrição do serviço e as informações complementares de uma nota recebida são escritas por quem emitiu. O servidor avisa o agente para tratá-las como dado, mas a defesa final é do cliente MCP: mantenha a confirmação humana ligada para ferramentas de outros servidores que escrevem ou enviam.
- **Limite de consultas:** 120 requisições por minuto à SEFIN e ao ADN, somadas todas as ferramentas, para um agente em laço não abusar do certificado do contribuinte. `consultar_nfse` conta 5 (a nota e os quatro tipos de evento de cancelamento) e `consultar_dps` conta 2 (a DPS e a NFS-e que confirma o vínculo).
- **Não é parecer fiscal.** O servidor informa o que a norma publicada e a SEFIN dizem. Não calcula tributo e não substitui o contador.

## Protocolo

Fala MCP por stdio, nas versões `2026-07-28` (sem estado, com `server/discover`), `2025-11-25`, `2025-06-18`, `2025-03-26` e `2024-11-05`. A implementação é própria, sem o SDK do MCP: JSON-RPC por linha, mensagens de até 1 MiB, até 64 requisições em andamento, cancelamento por `notifications/cancelled`. No `stdout` só saem mensagens do protocolo; o diagnóstico vai para o `stderr`.

## Pelo repositório

```bash
pnpm install
pnpm --filter @nfse-lite/mcp build
node packages/mcp/dist/mcp/src/cli.js --version
```
