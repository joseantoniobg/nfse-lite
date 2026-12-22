# @nfse-lite/bench

Benchmark público do nfse-lite contra os SDKs de NFS-e Nacional para Node. Todos fazem a mesma nota, contra o mesmo [simulador](../mock/README.md), com o mesmo certificado.

## Resultado

| SDK | Versão | Leiaute | Valida XSD | Instalado | Pacotes | Partida | DPS/s | Emissões/s | RSS de pico | RSS acima do piso do Node |
|---|---|---|---|---|---|---|---|---|---|---|
| **nfse-lite** | 0.0.0 | 1.02 | validador gerado dos XSDs | **0,4 MB** | **1** | **14,4 ms** | **2.672** | **1.242** | **103 MB** | **1,4 MB** |
| @useinvio/nfse-sdk | 3.3.1 | 1.01 | libxml2-wasm | 5,1 MB | 7 | 87,0 ms | 516 | —¹ | —¹ | —¹ |
| nfse-js | 0.3.0 | 1.01 | não (opcional) | 15,6 MB | 18 | 81,4 ms | 862 | 407 | 239 MB | 137 MB |
| open-nfse | 0.12.2 | 1.02 | xmllint-wasm | 32,8 MB | 68 | 182,7 ms | 34 | 32 | 224 MB | 123 MB |
| nfse-brazil-national | 1.1.0 | 1.00 | não (opcional) | 38,2 MB | 106 | 130,8 ms | 471 | 343 | 266 MB | 165 MB |
| nfse-nacional | 0.3.0 | 1.01 | Zod | 60,4 MB | 134 | 89,8 ms | 897 | 60 | 270 MB | 169 MB |
| *referência: `node:https` puro²* | — | — | — | — | — | — | — | 2.949 | 101 MB | (piso) |

Medianas de 10 rodadas, Node 24.21, macOS arm64 (Apple M5 Pro), 21/12/2026, à noite (horário de Brasília). RSS de pico em 1.000 emissões. Os p95, mínimos e máximos estão em [`resultados/2026-12-21-node24.json`](resultados/2026-12-21-node24.json).

1. O `@useinvio/nfse-sdk` tem o endereço da SEFIN fixo no código.
2. Faz as mesmas requisições, com a mesma nota e o mesmo tamanho de corpo comprimido (~2,2 KB), mTLS e keep-alive, sem montar, validar nem assinar nada. É o piso de memória do próprio Node nesse cenário: nenhum SDK em Node fica abaixo dele.

Contra a mediana dos concorrentes, o nfse-lite tem:

- partida **6,2×** mais rápida;
- **5,2×** mais DPS por segundo e **6,2×** mais emissões por segundo;
- tamanho instalado **82×** menor;
- memória acima do piso do Node de **1,4 MB contra 151 MB**. O valor do nfse-lite está dentro do ruído do próprio piso, que varia de 99 a 106 MB entre rodadas.

No RSS absoluto a diferença é 2,5×, porque os ~100 MB do piso entram na conta de todos.

## Como rodar

```sh
pnpm install && pnpm fixtures                 # certificado falso de teste
node packages/bench/src/preparar.ts           # npm pack do core + npm ci de cada adaptador (sem scripts)
node packages/bench/src/rodar.ts              # 10 rodadas; --n 1000 emissões; --so nfse-lite,open-nfse
```

Uma rodada completa (todos os SDKs, 10 rodadas ou mais, 1.000 emissões ou mais) fica em `packages/bench/resultados/<data de Brasília>-node<versão>.json`, com mediana, p95, mínimo e máximo de cada métrica. As parciais vão para um diretório temporário, cujo caminho é impresso no fim. O benchmark usa só o certificado falso das fixtures: ele roda código de SDKs de terceiros, que não pode ver um certificado real. Cada processo filho recebe só o `PATH` do ambiente. No GitHub Actions, o workflow `Benchmark` roda sob demanda e a cada versão.

## Método

- **Mesma nota:** está em [`adaptadores/dados.mjs`](adaptadores/dados.mjs). É um serviço nacional (cTribNac 010101), de prestador do Simples Nacional, com tomador CNPJ e dados fictícios. Cada adaptador converte a nota para o formato do seu SDK e usa só a API pública dele.
- **Isolamento:**
  - cada SDK fica no seu próprio `node_modules`, com a versão fixada no `package-lock.json`, instalado com `npm ci --ignore-scripts`;
  - o nfse-lite entra como sai do `npm pack`;
  - cada cenário de cada rodada roda num processo novo (`node --expose-gc`);
  - o mock roda em outro processo, para que a memória dele não conte.
- **Cenários:**
  - **Partida:** do `import` do SDK até ter a 1ª DPS assinada e compactada, passando pela leitura do .pfx. O executor confere se a saída é uma DPS com o Id certo e assinada.
  - **DPS/s:** monta, valida (como o SDK faz por padrão), assina e compacta 1.000 DPS em sequência, depois de 50 de aquecimento.
  - **Emissões:** 1.000 emissões em sequência contra o mock (mTLS, HTTPS real), depois uma consulta e um cancelamento. O *RSS de pico* é o `maxRSS` do processo.
  - **Piso:** a linha de referência faz as mesmas requisições com `node:https` puro. O *RSS acima do piso* é a mediana do SDK menos a da referência: o que o SDK custa além do que o Node já gasta para fazer HTTPS com mTLS.
- **Executor em JavaScript:** o `cenario.mjs` é JavaScript de propósito. Rodar um `.ts` faz o Node carregar o removedor de tipos, que soma ~24 MB a todo processo e escondia a diferença: a 1ª medição, com o executor em TypeScript, deu 122 MB para o nfse-lite.
  - **Instalado:** a soma dos bytes do `node_modules` do adaptador e o número de pacotes.
- **Justiça:** o que cada SDK faz a mais ou a menos fica na coluna de escopo; os detalhes estão no `escopo` de cada adaptador. Exemplos:
  - quem valida contra o XSD, e com o quê;
  - quem traz PDF;
  - qual leiaute gera;
  - quem não confere o certificado do servidor.

  Se o seu SDK estiver mal representado, abra um PR corrigindo o adaptador dele.

## Limites conhecidos

- O `@useinvio/nfse-sdk` tem o endereço da SEFIN fixo no código. Por isso ele fica fora das emissões contra o mock; os outros cenários valem.
- O `open-nfse` valida cada DPS com o xmllint-wasm, que abre um Worker novo a cada chamada. Medimos o caminho padrão dele (validação ligada); a consulta de CEP no ViaCEP fica desligada, porque iria à internet.
- O mock não confere assinatura nem XSD da DPS recebida. A vazão de emissões mede o cliente, não a SEFIN.
