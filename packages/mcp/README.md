# @nfse-lite/mcp

Servidor [MCP](https://modelcontextprotocol.io) da **NFS-e Nacional** para agentes de IA (Claude, Cursor, VS Code e qualquer cliente MCP). Com ele o agente consulta notas e eventos na SEFIN Nacional e no ADN, explica códigos de rejeição pelo catálogo oficial, confere os dados de uma DPS antes da emissão e diz quando o grupo IBS/CBS da reforma tributária é obrigatório, citando a norma.

- **Só leitura.** Não emite, não cancela e não substitui nota. Contra a SEFIN e o ADN ele só faz `GET`.
- **Sem dependências.** Só o Node (≥ 22). O pacote traz o [nfse-lite](../../README.md) embutido e não instala mais nada.
- **Funciona sem certificado.** Quatro ferramentas são locais. As consultas pedem o certificado A1 do contribuinte.
- **Respostas conferidas.** Toda NFS-e e todo evento têm a assinatura da SEFIN conferida até a raiz ICP-Brasil antes de chegar ao agente.

## Instalação

Com Node.js 22 ou mais recente, comece **sem certificado**. O cliente inicia o servidor por `npx`, e as ferramentas locais já ficam disponíveis.

### Claude Code

```bash
claude mcp add nfse -- npx -y @nfse-lite/mcp
```

### GitHub Copilot no VS Code: `.mcp.json` na raiz

Para uma configuração nova, use o formato portátil do [GitHub Copilot](https://code.visualstudio.com/docs/agents/reference/mcp-configuration#_portable-configuration). Salve o exemplo como `.mcp.json` na raiz do workspace. Para configuração pessoal, o Copilot usa `~/.copilot/mcp-config.json` (ou `$COPILOT_HOME/mcp-config.json`).

```json
{
  "mcpServers": {
    "nfse": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@nfse-lite/mcp"]
    }
  }
}
```

### VS Code: `.vscode/mcp.json` (formato legado)

O [formato gerenciado pelo editor](https://code.visualstudio.com/docs/agents/reference/mcp-configuration#_editor-managed-configuration-for-local-harness-compatibility) usa `servers`, não `mcpServers`. Use este exemplo se o projeto já utiliza `.vscode/mcp.json`; não cadastre o mesmo servidor nos dois arquivos.

```json
{
  "servers": {
    "nfse": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@nfse-lite/mcp"]
    }
  }
}
```

### Claude Desktop e Cursor

Use `mcpServers` nos dois clientes, mas em arquivos diferentes:

- **Claude Desktop:** abra **Settings → Developer → Edit Config** para editar `claude_desktop_config.json`.
- **Cursor:** use `.cursor/mcp.json` na raiz do projeto ou `~/.cursor/mcp.json` para todos os projetos.

```json
{
  "mcpServers": {
    "nfse": {
      "command": "npx",
      "args": ["-y", "@nfse-lite/mcp"]
    }
  }
}
```

### Primeiro teste

Pergunte **"O que significa o erro E0855 na NFS-e Nacional?"** e confira se o cliente chama `explicar_erro`. Esse teste não precisa de certificado nem de dados de uma nota.

### Consultas com certificado A1

Disponibilize `NFSE_CERT_ARQUIVO` e `NFSE_CERT_SENHA` no ambiente que executa o cliente ou servidor MCP (no host remoto ou contêiner, se for o caso). Para o Copilot no VS Code, acrescente a propriedade `env` abaixo à entrada `nfse` no arquivo portátil; as referências são resolvidas quando o servidor inicia:

```json
{
  "env": {
    "NFSE_CERT_ARQUIVO": "${NFSE_CERT_ARQUIVO}",
    "NFSE_CERT_SENHA": "${NFSE_CERT_SENHA}"
  }
}
```

Em `.vscode/mcp.json`, use `${env:NFSE_CERT_ARQUIVO}` e `${env:NFSE_CERT_SENHA}` nos mesmos campos.

O Claude Code lê o mesmo `.mcp.json` da raiz do projeto e resolve as mesmas referências `${NOME}`. Com o `claude mcp add` acima, inicie o `claude` num terminal em que as duas variáveis já estejam exportadas: o servidor as recebe do ambiente, e a senha não passa pela linha de comando.

No Claude Desktop, os valores vão escritos no bloco `env` da entrada `nfse`, no `claude_desktop_config.json`:

```json
{
  "env": {
    "NFSE_CERT_ARQUIVO": "/caminho/para/certificado.pfx",
    "NFSE_CERT_SENHA": "senha-do-certificado"
  }
}
```

Esse arquivo fica na sua pasta de usuário, fora de qualquer repositório, e guarda a senha em texto puro: proteja-o como protege o `.pfx`. Nos outros clientes, use a referência de ambiente ou o mecanismo de segredos do próprio cliente, e não copie a sintaxe de um cliente para o arquivo de outro.

Com o certificado, dá para perguntar: "a nota de chave 3550… foi cancelada?", "quais notas recebi desde ontem?", "essa DPS já virou nota?".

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

O processo do servidor lê as variáveis de ambiente abaixo. Nenhuma ferramenta recebe caminho de arquivo, senha ou endereço: o agente não escolhe o certificado nem o servidor consultado.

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
- **A senha nunca vai para um arquivo do repositório.** No `.mcp.json` e no `.vscode/mcp.json`, use a referência de ambiente. Onde o cliente só aceita o valor escrito (o `claude_desktop_config.json`, por exemplo), ele fica em texto puro num arquivo do usuário: proteja esse arquivo como protege o `.pfx`.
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
