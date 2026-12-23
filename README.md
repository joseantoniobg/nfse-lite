# nfse-lite

SDK em TypeScript para a **NFS-e Nacional** (SEFIN Nacional e ADN), com **zero dependências em runtime** e pronto para os campos de IBS/CBS da reforma tributária.

**Documentação:** https://nfse.jabg.com.br

> **Versão `1.0.0`** ([no npm](https://www.npmjs.com/package/nfse-lite): `npm install nfse-lite`), pronta para o IBS/CBS que entra em 01/03/2027. A API segue o SemVer: mudança que quebra só em versão major. O que muda fica no [CHANGELOG](CHANGELOG.md).

## Uso

```ts
import { carregarCertificado } from 'nfse-lite/cert';
import { gerarDps } from 'nfse-lite/dps';
import { montarDps } from 'nfse-lite/montar';
import { criarClienteSefin, ErroSefin } from 'nfse-lite/sefin';
import { explicarErros } from 'nfse-lite/erros';

const certificado = await carregarCertificado({ arquivo: 'empresa.pfx', senha });
const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita' });
// Id, datas, regime e valores derivados; recusa já aqui o que a SEFIN recusaria (ex.: grupo IBS/CBS faltando).
const infDPS = montarDps({
  ambiente: 'producaoRestrita',
  prestador: { cnpj: '12.345.678/0001-95', municipio: '3550308', opSimpNac: '3' },
  tomador: { cnpj: '11.222.333/0001-81', nome: 'Cliente Ltda' },
  serie: 900,
  numero: 7,
  servico: { cTribNac: '01.01.01', cNBS: '1.1502.20.00', descricao: 'Desenvolvimento de software sob encomenda.' },
  valores: { servico: '1500.00' },
});
try {
  // Valida contra o leiaute oficial, assina e envia. Não duplica nota se a resposta se perder.
  const nota = await sefin.emitir(await gerarDps('1.02', infDPS, { certificado }));
  console.log(nota.chaveAcesso);
} catch (e) {
  if (!(e instanceof ErroSefin)) throw e;
  // Cada rejeição com a mensagem oficial do catálogo e o campo envolvido (ex.: infDPS.toma.CNPJ).
  // O texto da resposta (descricao/complemento) pode trazer dados da nota: cuidado ao gravar em log.
  for (const m of await explicarErros(e)) console.error(m.codigo, m.info?.campos.join(', '), m.info?.mensagem);
}
```

| Módulo | O que faz | Documentação |
|---|---|---|
| `nfse-lite/cert` | Lê o certificado A1 (.pfx), inclusive os legados com RC2 | [bastidores](docs/bastidores.md) |
| `nfse-lite/dps` | Tipos e validação gerados dos XSDs oficiais (1.01 e 1.02), assinatura XMLDSig | [leiaute](docs/leiaute.md) |
| `nfse-lite/montar` | Monta a DPS 1.02 de dados de negócio: Id, datas, regime, valores, e confere o grupo IBS/CBS pelas regras | [montar](docs/montar.md) |
| `nfse-lite/sefin` | Emissão idempotente, substituição, consultas, cancelamento e eventos | [sefin](docs/sefin.md) |
| `nfse-lite/adn` | Distribuição por NSU, eventos de uma NFS-e e parâmetros municipais (alíquotas, convênio, retenções) | [adn](docs/adn.md) |
| `nfse-lite/erros` | Catálogo dos 616 códigos de erro, gerado das planilhas oficiais e do Swagger do ADN | [erros](docs/erros.md) |
| `nfse-lite/regras` | Quando o grupo IBS/CBS é obrigatório: data, hipótese e norma (Atos Conjuntos RFB/CGIBS nº 4 e nº 7/2026), em dados versionados | [regras](docs/regras.md) |
| `@nfse-lite/mock` | Simulador da SEFIN e do ADN com mTLS, para testes e benchmark, em código, CLI ou Docker | [mock](packages/mock/README.md) |
| `@nfse-lite/mcp` | Servidor MCP para agentes de IA (Claude, Cursor, VS Code): consulta notas e eventos, explica rejeições, confere a DPS e diz quando o IBS/CBS é obrigatório. Só leitura | [mcp](packages/mcp/README.md) |

## Por que mais um SDK?

Os SDKs de NFS-e Nacional para Node ocupam de 5 a 60 MB instalados e dependem de node-forge, xml-crypto e libxml em WASM. O nfse-lite usa só o que já vem no Node (`node:crypto`, `node:https`, `node:zlib`). Cada afirmação de desempenho sai de um [benchmark público e reproduzível](packages/bench/README.md). Nele, cada SDK roda em processo próprio, faz a mesma nota contra o mesmo simulador com mTLS e está instalado do npm numa versão fixa:

![Benchmark: pacotes instalados, tamanho instalado, memória acima do piso do Node, partida, DPS por segundo e emissões por segundo do nfse-lite contra os outros SDKs de NFS-e Nacional para Node](packages/bench/resultados/grafico.svg)

| SDK | Versão | Leiaute | Valida XSD | Instalado | Pacotes | Partida | DPS/s | Emissões/s | RSS de pico | RSS acima do piso do Node |
|---|---|---|---|---|---|---|---|---|---|---|
| **nfse-lite** | 0.0.0 | 1.02 | validador gerado dos XSDs | **0,5 MB** | **1** | **14,7 ms** | **2.696** | **853**³ | **113 MB** | **7,5 MB** |
| @useinvio/nfse-sdk | 3.3.1 | 1.01 | libxml2-wasm | 5,1 MB | 7 | 85,9 ms | 521 | —¹ | —¹ | —¹ |
| nfse-js | 0.3.0 | 1.01 | não (opcional) | 15,6 MB | 18 | 78,9 ms | 875 | 369 | 233 MB | 128 MB |
| open-nfse | 0.12.2 | 1.02 | xmllint-wasm | 32,8 MB | 68 | 182,8 ms | 35 | 33 | 220 MB | 115 MB |
| nfse-brazil-national | 1.1.0 | 1.00 | não (opcional) | 38,2 MB | 106 | 124,7 ms | 489 | 329 | 244 MB | 139 MB |
| nfse-nacional | 0.3.0 | 1.01 | Zod | 60,4 MB | 134 | 83,7 ms | 943 | 61 | 254 MB | 149 MB |
| *referência: `node:https` puro²* | — | — | — | — | — | — | — | 1.434 | 105 MB | (piso) |

Medianas de 10 rodadas, Node 24.21, macOS arm64 (Apple M5 Pro), 22/12/2026, de madrugada (horário de Brasília). RSS de pico em 1.000 emissões. Os p95, mínimos e máximos estão em [`resultados/2026-12-22-node24.json`](packages/bench/resultados/2026-12-22-node24.json).

1. O `@useinvio/nfse-sdk` tem o endereço da SEFIN fixo no código.
2. Faz as mesmas requisições, com a mesma nota e o mesmo tamanho de corpo comprimido (~2,2 KB), mTLS e keep-alive, sem montar, validar nem assinar nada. É o piso de memória do próprio Node nesse cenário: nenhum SDK em Node fica abaixo dele.
3. Inclui a conferência da assinatura da SEFIN em cada resposta (C14N, RSA e cadeia de certificados, aqui com a AC do mock). Em 21/12, antes dela, o nfse-lite ficava 1,4 MB acima do piso.

Contra a mediana dos concorrentes, o nfse-lite tem:

- partida **5,8×** mais rápida;
- **5,2×** mais DPS por segundo e **4,4×** mais emissões por segundo;
- tamanho instalado **70×** menor;
- memória acima do piso do Node de **7,5 MB contra 133 MB**, ou 18× menos. O próprio piso varia de 103 a 109 MB entre rodadas.

No RSS absoluto a diferença é 2,1×, porque os ~105 MB do piso entram na conta de todos.

Nesta rodada a máquina estava mais lenta que na de 21/12: a referência caiu de 2.949 para 1.434 emissões por segundo, e os concorrentes também caíram. As razões contra a mediana valem dentro de cada rodada. A rodada anterior está em [`resultados/2026-12-21-node24.json`](packages/bench/resultados/2026-12-21-node24.json).

Primeira medição, só da leitura do certificado A1, contra o node-forge ([detalhes](docs/bastidores.md)):

| | nfse-lite | node-forge |
|---|---|---|
| Ler um .pfx moderno (AES-256) | 0,93 ms | 13,6 ms |
| Memória a mais após 200 leituras | ~11 MB | ~74 MB |
| Tamanho em disco | 60 KB | 1,8 MB |

Com um e-CNPJ de verdade no formato legado (RC2-40), que o Node sozinho não consegue abrir: 1,73 ms contra 3,97 ms, e 6,5 MB contra 39,7 MB de memória a mais.

## Desenvolvimento

Requer Node 22+, pnpm e OpenSSL 3 (para gerar os certificados falsos dos testes).

```sh
pnpm install
pnpm fixtures   # gera certificados de teste em packages/core/test/fixtures/generated
pnpm verificar  # typecheck, código gerado em dia, testes e gates (zero deps, tamanho, privacidade)
pnpm codegen    # regenera tipos, validador e catálogo de erros a partir de spec/ (veja spec/README.md)
```

Antes de cada PR, a mudança passa pela revisão do Codex (`.claude/skills/revisar`). As regras do projeto estão em [AGENTS.md](AGENTS.md).

Certificados reais nunca entram no repositório. Para testes locais com um A1 de verdade, use `.env.local` (veja `.env.local.example`).

O site de documentação fica em [`site/`](site/README.md) e copia as páginas de `docs/`.

## Licença

[MIT](LICENSE)
