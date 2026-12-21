# nfse-lite

SDK em TypeScript para a **NFS-e Nacional** (SEFIN Nacional e ADN), com **zero dependências em runtime** e pronto para os campos de IBS/CBS da reforma tributária.

> 🚧 Em construção. A meta é a versão 1.0 até 01/03/2027. Veja o [plano](docs/plano.md).
>
> Marco de 21/12/2026: primeira NFS-e v1.02 autorizada na produção restrita, montada, assinada e enviada sem nenhuma dependência ([detalhes](docs/s0-spike.md)).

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
pnpm test
pnpm typecheck
pnpm codegen    # regenera tipos e validador a partir de spec/xsd (veja docs/leiaute.md)
```

Certificados reais nunca entram no repositório. Para testes locais com um A1 de verdade, use `.env.local` (veja `.env.local.example`).

## Licença

[MIT](LICENSE)
