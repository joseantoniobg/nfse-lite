---
title: Começando
description: Instalar, carregar o certificado, montar a DPS, emitir e tratar os erros.
---

O nfse-lite fala com a **SEFIN Nacional** (emissão, consultas e eventos da NFS-e) e com o **ADN** (distribuição de documentos e parâmetros municipais), no leiaute 1.02 da NT 009.

## Requisitos e instalação

Node.js 22 ou mais novo, em ESM. O pacote não tem dependências.

```sh
npm install nfse-lite@next   # versão candidata 1.0.0-rc; a 1.0 sai até 01/03/2027
```

Cada parte é um subpath, para você carregar só o que usa:

| Subpath | O que faz |
|---|---|
| `nfse-lite/cert` | Lê o certificado A1 (.pfx) |
| `nfse-lite/montar` | Monta a DPS a partir de dados de negócio |
| `nfse-lite/dps` | Valida contra o leiaute oficial e assina |
| `nfse-lite/sefin` | Emite, consulta, cancela e substitui |
| `nfse-lite/adn` | Distribuição por NSU e parâmetros municipais |
| `nfse-lite/erros` | Explica os códigos de rejeição |
| `nfse-lite/regras` | Quando o grupo IBS/CBS é obrigatório |

## Emitir uma nota

```ts
import { carregarCertificado } from 'nfse-lite/cert';
import { montarDps } from 'nfse-lite/montar';
import { gerarDps } from 'nfse-lite/dps';
import { criarClienteSefin, ErroSefin } from 'nfse-lite/sefin';
import { explicarErros } from 'nfse-lite/erros';

const certificado = await carregarCertificado({ arquivo: 'empresa.pfx', senha: process.env.SENHA_PFX! });
const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita' });

const infDPS = montarDps({
  ambiente: 'producaoRestrita',
  prestador: { cnpj: '12.345.678/0001-95', im: '12345', municipio: '3550308', opSimpNac: '3' },
  tomador: { cnpj: '11.222.333/0001-81', nome: 'Cliente Ltda' },
  serie: 900,
  numero: 7,
  servico: { cTribNac: '01.01.01', cNBS: '1.1502.20.00', descricao: 'Desenvolvimento de software sob encomenda.' },
  valores: { servico: '1500.00' },
});

let nota;
try {
  nota = await sefin.emitir(await gerarDps('1.02', infDPS, { certificado }));
} catch (e) {
  if (e instanceof ErroSefin) {
    for (const m of await explicarErros(e)) console.error(m.codigo, m.info?.campos.join(', '), m.info?.mensagem);
  }
  throw e;
}
// Guarde a chave de acesso (50 dígitos): é com ela que se consulta e cancela a nota.
const chave = nota.chaveAcesso;
console.log('NFS-e emitida', { recuperada: nota.recuperada }); // a chave identifica a nota: não a mande para o log
```

- **Dados fictícios:** os CNPJs, a inscrição municipal e o município (São Paulo, `3550308`) são de exemplo. Use os seus.
- **`producaoRestrita`** é a homologação da SEFIN, sem valor fiscal. Troque por `producao` quando estiver pronto.
- **Número da DPS:** a série e o número formam o Id. Use um número novo a cada nota. Reenviar o mesmo Id não gera outra nota: o cliente devolve a que já existe, com `recuperada: true`.
- **Certificado:** a senha não deve ficar no código. O arquivo é lido uma vez e serve para assinar e para o mTLS.

## Os três erros

| Erro | Quando | O que fazer |
|---|---|---|
| `ErroValidacao` | Antes de enviar: leiaute ou regra conferida pelo montador | Corrigir os campos listados em `erros` (cada um com `caminho` e `mensagem`) |
| `ErroSefin` | A SEFIN respondeu e recusou | Corrigir; repetir igual não adianta. `explicarErros` traduz os códigos |
| `ErroComunicacao` | Sem resposta utilizável (rede, tempo, assinatura que não confere) | Se `enviado` for `true`, a nota pode existir: consulte antes de repetir, ou reenvie o mesmo XML |

## Cancelar

```ts
import { gerarPedidoEvento } from 'nfse-lite/dps';

// Data e hora de Brasília (UTC-3), 30 s atrás para não cair no futuro do relógio da SEFIN.
const dhEvento = new Date(Date.now() - 3 * 3600_000 - 30_000).toISOString().slice(0, 19) + '-03:00';

const pedido = await gerarPedidoEvento(
  '1.02',
  {
    Id: `PRE${chave}101101`,
    tpAmb: '2',
    verAplic: 'meu-sistema-1.0',
    dhEvento,
    CNPJAutor: '12345678000195', // o CNPJ do prestador
    chNFSe: chave,
    e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Erro na emissão da nota.' },
  },
  { certificado },
);
const evento = await sefin.registrarEvento(chave, pedido);
```

A substituição (`sefin.substituir`) e os demais eventos estão na [referência da SEFIN](/referencia/sefin/).

## Testar sem certificado real

O [simulador](/ferramentas/simulador/) imita a SEFIN e o ADN com mTLS, assinatura e os comportamentos reais observados na produção restrita. Ele roda no próprio teste, pela CLI ou no Docker.

## O que o SDK não faz

Não calcula tributos nem dá parecer fiscal. Ele preenche, valida e confere a nota com os dados e as alíquotas que você informa, e diz o que a norma publicada exige. Também só atende o padrão nacional: os padrões municipais antigos (ABRASF, GINFES etc.) ficam de fora.
