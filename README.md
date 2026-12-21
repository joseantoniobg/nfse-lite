# nfse-lite

SDK em TypeScript para a **NFS-e Nacional** (SEFIN Nacional e ADN), com **zero dependências em runtime** e pronto para os campos de IBS/CBS da reforma tributária.

> 🚧 Em construção. A meta é a versão 1.0 até 01/03/2027. Veja o [plano](docs/plano.md).
>
> Marco de 21/12/2026: primeira NFS-e v1.02 autorizada na produção restrita, montada, assinada e enviada sem nenhuma dependência ([detalhes](docs/s0-spike.md)).

## Uso

```ts
import { carregarCertificado } from 'nfse-lite/cert';
import { gerarDps } from 'nfse-lite/dps';
import { criarClienteSefin, ErroSefin } from 'nfse-lite/sefin';
import { explicarErros } from 'nfse-lite/erros';

const certificado = await carregarCertificado({ arquivo: 'empresa.pfx', senha });
const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita' });
try {
  // Valida contra o leiaute oficial, monta, assina e envia. Não duplica nota se a resposta se perder.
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
| `nfse-lite/cert` | Lê o certificado A1 (.pfx), inclusive os legados com RC2 | [s0-spike](docs/s0-spike.md) |
| `nfse-lite/dps` | Tipos e validação gerados dos XSDs oficiais (1.01 e 1.02), assinatura XMLDSig | [leiaute](docs/leiaute.md) |
| `nfse-lite/sefin` | Emissão idempotente, substituição, consultas, cancelamento e eventos | [sefin](docs/sefin.md) |
| `nfse-lite/adn` | Distribuição por NSU, eventos de uma NFS-e e parâmetros municipais (alíquotas, convênio, retenções) | [adn](docs/adn.md) |
| `nfse-lite/erros` | Catálogo dos 616 códigos de erro, gerado das planilhas oficiais e do Swagger do ADN | [erros](docs/erros.md) |
| `@nfse-lite/mock` | Simulador da SEFIN e do ADN com mTLS, para testes e benchmark, em código, CLI ou Docker | [mock](packages/mock/README.md) |

## Por que mais um SDK?

Os SDKs de NFS-e Nacional para Node ocupam de 4 a 75 MB instalados e dependem de node-forge, xml-crypto e libxml em WASM. O nfse-lite usa só o que já vem no Node (`node:crypto`, `node:https`, `node:zlib`). Cada afirmação de desempenho sai de um benchmark público e reproduzível.

Primeira medição, só da leitura do certificado A1, contra o node-forge ([detalhes](docs/s0-spike.md)):

| | nfse-lite | node-forge |
|---|---|---|
| Ler um .pfx moderno (AES-256) | 0,93 ms | 13,6 ms |
| Memória a mais após 200 leituras | ~11 MB | ~74 MB |
| Tamanho em disco | 60 KB | 1,8 MB |

Com um e-CNPJ real emitido em 2026, que usa RC2-40 e que o Node sozinho não consegue abrir: 1,73 ms contra 3,97 ms, e 6,5 MB contra 39,7 MB de memória a mais.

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

## Licença

[MIT](LICENSE)
