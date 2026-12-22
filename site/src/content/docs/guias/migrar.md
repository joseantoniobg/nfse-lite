---
title: Migrar de outro SDK
description: Do open-nfse, nfse-nacional, nfse-brazil-national, nfse-js ou @useinvio/nfse-sdk para o nfse-lite, com o de/para dos campos.
---

Este guia mostra, para cada SDK de NFS-e Nacional para Node que entra no [benchmark](/benchmark/), como o mesmo fluxo fica no nfse-lite: carregar o certificado, montar a DPS, emitir, consultar e cancelar.

O código "antes" de cada seção vem dos [adaptadores do benchmark](https://github.com/joseantoniobg/nfse-lite/tree/main/packages/bench/adaptadores), que rodam contra o simulador da SEFIN. São usos reais da API de cada SDK, nas versões fixadas no benchmark, resumidos aqui. Se o seu SDK mudou desde então, ou se você conhece um jeito melhor de usá-lo, o adaptador aceita PR.

## O que muda em qualquer caso

| Etapa | No nfse-lite |
|---|---|
| Certificado | `carregarCertificado` lê o .pfx uma vez, sem dependências: `node:crypto` e, para os antigos em RC2, uma implementação própria em TypeScript. O mesmo objeto serve para assinar e para o mTLS. |
| Montar a DPS | `montarDps` recebe dados de negócio e calcula o Id, as datas no fuso de Brasília e os campos derivados. Quem já monta o `infDPS` do leiaute pode passar o objeto direto ao `gerarDps`. |
| Validar e assinar | `gerarDps('1.02', infDPS, { certificado })` valida contra os XSDs oficiais (validador gerado, sem WASM nem `xmllint`) e assina com RSA-SHA256. |
| Emitir | `sefin.emitir(xml)` é idempotente: se a resposta se perde, o cliente consulta antes de reenviar e nunca duplica a nota. |
| Resposta da SEFIN | A assinatura da SEFIN em cada nota e evento é conferida até a raiz ICP-Brasil. |
| Erros | Três classes: `ErroValidacao` (antes de enviar), `ErroSefin` (a SEFIN recusou) e `ErroComunicacao` (sem resposta utilizável). `explicarErros` traduz os códigos. Veja [Começando](/guias/comecando/#os-três-erros). |
| PDF (DANFSe) | O nfse-lite não gera. Fica para depois da 1.0. Se você usa o PDF de outro SDK, mantenha essa parte onde está. |
| Leiaute | 1.02 (NT 009, com o grupo IBS/CBS) por padrão. A 1.01 continua disponível com `gerarDps('1.01', ...)` e `criarClienteSefin({ versao: '1.01' })`. |

## O fluxo no nfse-lite

É o "depois" de todas as seções abaixo: a mesma nota dos adaptadores (prestador do Simples Nacional, tomador com CNPJ, serviço nacional), com dados fictícios.

```ts
import { carregarCertificado } from 'nfse-lite/cert';
import { montarDps } from 'nfse-lite/montar';
import { gerarDps, gerarPedidoEvento } from 'nfse-lite/dps';
import { criarClienteSefin } from 'nfse-lite/sefin';

const certificado = await carregarCertificado({ arquivo: 'empresa.pfx', senha: process.env.SENHA_PFX! });
const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita' });

const infDPS = montarDps({
  ambiente: 'producaoRestrita',
  prestador: { cnpj: '12345678000195', im: '12345', municipio: '3550308', opSimpNac: '3', regApTribSN: '1', regEspTrib: '0' },
  tomador: {
    cnpj: '11222333000181',
    nome: 'Cliente Ltda',
    email: 'financeiro@example.com',
    endereco: { municipio: '3550308', cep: '01001000', logradouro: 'Praça da Sé', numero: '100', bairro: 'Sé' },
  },
  serie: 900,
  numero: 8,
  servico: { cTribNac: '010101', cNBS: '115022000', descricao: 'Desenvolvimento de software sob encomenda.', municipioPrestacao: '3550308' },
  valores: { servico: '1000.00', issqn: { tributacao: '1', retencao: '1' }, totalTributos: { pTotTribSN: '6.00' } },
});

// Emitir: valida, assina e envia. Sem rede, gerarDps sozinho já devolve o XML assinado.
const nota = await sefin.emitir(await gerarDps('1.02', infDPS, { certificado }));
const chave = nota.chaveAcesso;

// Consultar: o XML da NFS-e, ou null se a chave não existir.
const consulta = await sefin.consultarNfse(chave);
const nfseXml = consulta?.nfseXml;

// Cancelar (evento 101101). dhEvento em Brasília, 30 s atrás.
const dhEvento = new Date(Date.now() - 3 * 3600_000 - 30_000).toISOString().slice(0, 19) + '-03:00';
const pedido = await gerarPedidoEvento(
  '1.02',
  {
    Id: `PRE${chave}101101`,
    tpAmb: '2',
    verAplic: 'meu-sistema-1.0',
    dhEvento,
    CNPJAutor: '12345678000195',
    chNFSe: chave,
    e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Erro na emissão da nota.' },
  },
  { certificado },
);
await sefin.registrarEvento(chave, pedido);
sefin.fechar();
void nfseXml;
```

## open-nfse

Versão analisada: 0.12.2. É o mais próximo do nfse-lite em escopo: também gera a DPS 1.02 (`layout: 'nt009'`).

```js
import { Ambiente, buildDps, JustificativaCancelamento, NfseClient } from 'open-nfse';

const cliente = new NfseClient({ layout: 'nt009', ambiente: Ambiente.ProducaoRestrita, certificado: { pfx, password: senha } });
const params = buildDps({
  layout: 'nt009',
  emitente: { cnpj, codMunicipio, inscricaoMunicipal, regime: { opSimpNac, regEspTrib, regApTribSN } },
  serie, nDPS, tpAmb: '2', dhEmi: new Date(), dCompet: new Date(), verAplic,
  servico: { cTribNac, cNBS, descricao, codMunicipioPrestacao },
  valores: { vServ: 1000, tribISSQN, tpRetISSQN, pTotTribSN: 6 },
  tomador: { documento: { CNPJ }, nome, email, endereco: { codMunicipio, cep, logradouro, numero, bairro } },
});
const { chaveAcesso } = await cliente.emitirDpsPronta(params);
const { xmlNfse } = await cliente.fetchByChave(chaveAcesso);
await cliente.cancelar({ chaveAcesso, autor: { CNPJ: cnpj }, cMotivo: JustificativaCancelamento.ErroEmissao, xMotivo });
```

| open-nfse | nfse-lite (`montarDps`) |
|---|---|
| `tpAmb: '2'` | `ambiente: 'producaoRestrita'` |
| `emitente.cnpj`, `emitente.inscricaoMunicipal` | `prestador.cnpj`, `prestador.im` |
| `emitente.codMunicipio` | `prestador.municipio` |
| `emitente.regime.{opSimpNac, regApTribSN, regEspTrib}` | `prestador.{opSimpNac, regApTribSN, regEspTrib}` |
| `serie`, `nDPS` | `serie`, `numero` |
| `dhEmi` (Date) | `emissao` (Date; padrão: agora menos 30 s) |
| `dCompet` (Date) | `competencia` (`'AAAA-MM-DD'`; padrão: a data da emissão em Brasília) |
| `verAplic` | `versaoAplicativo` |
| `servico.codMunicipioPrestacao` | `servico.municipioPrestacao` |
| `valores.vServ` | `valores.servico` |
| `valores.tribISSQN`, `valores.tpRetISSQN` | `valores.issqn.tributacao`, `valores.issqn.retencao` |
| `valores.pTotTribSN` | `valores.totalTributos.pTotTribSN` (texto, `'6.00'`) |
| `tomador.documento.CNPJ` | `tomador.cnpj` |
| `tomador.endereco.codMunicipio` | `tomador.endereco.municipio` |

| open-nfse | nfse-lite |
|---|---|
| `new NfseClient({ certificado: { pfx, password } })` | `carregarCertificado` + `criarClienteSefin` |
| `emitirDpsPronta(params)` | `sefin.emitir(await gerarDps('1.02', infDPS, { certificado }))` |
| `emitirDpsPronta(params, { dryRun: true })` | `gerarDps(...)` sem enviar, e `compactar` se quiser o base64 |
| `fetchByChave(chave).xmlNfse` | `(await sefin.consultarNfse(chave))?.nfseXml` |
| `cancelar({ ..., cMotivo: JustificativaCancelamento.ErroEmissao })` | `gerarPedidoEvento` com `cMotivo: '1'` + `sefin.registrarEvento` |

Diferenças que você vai notar:

- O open-nfse consulta o CEP do tomador no ViaCEP (`skipCepValidation` desliga). O nfse-lite não chama nenhum serviço além da SEFIN e do ADN.
- O open-nfse gera o PDF; o nfse-lite ainda não.

## nfse-nacional

Versão analisada: 0.3.0. Gera a DPS 1.01 e valida com esquemas Zod derivados do XSD.

```js
import { ContribuinteService, TipoEvento } from 'nfse-nacional';

const svc = new ContribuinteService({ ambiente: 2, certificateData: pfx, certificatePassword: senha });
const r = await svc.emitir({
  infDps: {
    id, tipoAmbiente: 2, dataEmissao, numeroDps, serie, dataCompetencia, tipoEmitente: 1, codigoLocalEmissao,
    prestador: { cnpj, inscricaoMunicipal, regimeTributario: { opSimpNac: 3, regApTribSN: 1, regEspTrib: 0 } },
    tomador: { cnpj, nome, email, endereco: { cMun, cep, xLgr, nro, xBairro } },
    servico: { localPrestacao: { cLocPrestacao }, codigoServico: { cServTribNac, cNBSPrinc }, xDescServ },
    valores: { vServico: 1000 },
    tributacao: { issqn: { tributacaoIssqn: 1, tipoRetencaoIssqn: 1 }, percentualTotalTributosSN: 6 },
  },
});
const consulta = await svc.consultar(r.chaveAcesso); // consulta.nfse.originalXml
await svc.cancelar({ chNFSe: r.chaveAcesso, tipoEvento: TipoEvento.Cancelamento, tipoAmbiente: 2, cnpjAutor, cMotivo: 1, xMotivo, dhEvento });
```

| nfse-nacional | nfse-lite (`montarDps`) |
|---|---|
| `infDps.id` | calculado pelo `montarDps` (município, CNPJ, série e número) |
| `tipoAmbiente: 2` | `ambiente: 'producaoRestrita'` |
| `dataEmissao`, `dataCompetencia` | `emissao` (Date), `competencia` (`'AAAA-MM-DD'`), ambos com padrão |
| `numeroDps`, `serie` | `numero`, `serie` |
| `tipoEmitente: 1`, `codigoLocalEmissao` | o prestador emite (padrão), `prestador.municipio` |
| `prestador.inscricaoMunicipal` | `prestador.im` |
| `prestador.regimeTributario.{opSimpNac, regApTribSN, regEspTrib}` (números) | `prestador.{opSimpNac, regApTribSN, regEspTrib}` (texto: `'3'`, `'1'`, `'0'`) |
| `tomador.endereco.{cMun, cep, xLgr, nro, xBairro}` | `tomador.endereco.{municipio, cep, logradouro, numero, bairro}` |
| `servico.localPrestacao.cLocPrestacao` | `servico.municipioPrestacao` |
| `servico.codigoServico.{cServTribNac, cNBSPrinc}` | `servico.{cTribNac, cNBS}` |
| `servico.xDescServ` | `servico.descricao` |
| `valores.vServico` | `valores.servico` |
| `tributacao.issqn.{tributacaoIssqn, tipoRetencaoIssqn}` | `valores.issqn.{tributacao, retencao}` |
| `tributacao.percentualTotalTributosSN` | `valores.totalTributos.pTotTribSN` |

| nfse-nacional | nfse-lite |
|---|---|
| `svc.emitir(dados)`, rejeição em `cStat`/`xMotivo` | `sefin.emitir(xml)`, rejeição como `ErroSefin` |
| `svc.consultar(chave).nfse.originalXml` | `(await sefin.consultarNfse(chave))?.nfseXml` |
| `svc.cancelar({ tipoEvento: TipoEvento.Cancelamento, ... })` | `gerarPedidoEvento` + `sefin.registrarEvento` |

Diferenças que você vai notar:

- **Leiaute:** o nfse-nacional gera a 1.01. No nfse-lite, o padrão é a 1.02, que aceita a DPS sem o grupo IBS/CBS enquanto ele não é obrigatório (veja as [regras](/referencia/regras/)).
- **TLS:** na versão analisada, o nfse-nacional não confere o certificado do servidor (`rejectUnauthorized: false`). O nfse-lite confere o TLS e ainda a assinatura da SEFIN na resposta.
- O `emitir()` do nfse-nacional relê o .pfx a cada nota. No nfse-lite, o certificado é carregado uma vez.

## nfse-brazil-national

Versão analisada: 1.1.0. No perfil padrão, gera a DPS 1.00 e assina com RSA-SHA1.

```js
import { NfseNationalClient } from 'nfse-brazil-national';

const c = new NfseNationalClient({ baseURL, certificate: pfx, password: senha });
const r = await c.issueNfse({
  id, ambiente: '2', dataEmissao, versaoAplicacao, serie, numero, competencia, tipoEmitente: '1', municipioEmissao,
  prestador: { cnpj, optanteSimplesNacional: '3', regimeApuracaoTributacaoSN: '1', regimeEspecialTributacao: '0' },
  tomador: { cnpj, nome, email, endereco: { codigoMunicipio, cep, logradouro, numero, bairro } },
  servico: { municipioPrestacao, codigoTributacaoNacional, descricao, codigoNbs },
  valores: { valorServicos: '1000.00', tributacaoIssqn: '1', tipoRetencaoIssqn: '1', percentualTotalTributosSN: '6.00' },
});
const nfse = await c.getNfse(r.chaveAcesso);
await c.cancelNfse({
  id: NfseNationalClient.generateEventId(r.chaveAcesso, '101101'),
  ambiente: '2', versaoAplicacao, dataHoraEvento, cnpjAutor, chaveAcesso: r.chaveAcesso, codigoMotivo: '1', descricaoMotivo,
});
```

| nfse-brazil-national | nfse-lite (`montarDps`) |
|---|---|
| `id` | calculado pelo `montarDps` |
| `ambiente: '2'` | `ambiente: 'producaoRestrita'` |
| `dataEmissao`, `competencia` | `emissao` (Date), `competencia`, ambos com padrão |
| `versaoAplicacao` | `versaoAplicativo` |
| `tipoEmitente: '1'`, `municipioEmissao` | o prestador emite (padrão), `prestador.municipio` |
| `prestador.optanteSimplesNacional` | `prestador.opSimpNac` |
| `prestador.regimeApuracaoTributacaoSN` | `prestador.regApTribSN` |
| `prestador.regimeEspecialTributacao` | `prestador.regEspTrib` |
| `tomador.endereco.codigoMunicipio` | `tomador.endereco.municipio` |
| `servico.codigoTributacaoNacional`, `servico.codigoNbs` | `servico.cTribNac`, `servico.cNBS` |
| `valores.valorServicos` | `valores.servico` |
| `valores.tributacaoIssqn`, `valores.tipoRetencaoIssqn` | `valores.issqn.tributacao`, `valores.issqn.retencao` |
| `valores.percentualTotalTributosSN` | `valores.totalTributos.pTotTribSN` |

| nfse-brazil-national | nfse-lite |
|---|---|
| `issueNfse(dados)` | `sefin.emitir(await gerarDps('1.02', infDPS, { certificado }))` |
| `generateDpsXml(dados)` | `gerarDps(...)`, que já devolve o XML validado e assinado |
| `getNfse(chave)` (objeto) | `(await sefin.consultarNfse(chave))?.nfseXml` (XML) |
| `generateEventId(chave, '101101')` | `` `PRE${chave}101101` `` no `Id` do `gerarPedidoEvento` |
| `cancelNfse({ ... })` | `gerarPedidoEvento` + `sefin.registrarEvento` |

Diferenças que você vai notar:

- **Leiaute e assinatura:** DPS 1.02 e RSA-SHA256 no nfse-lite, contra 1.00 e RSA-SHA1 no perfil padrão do nfse-brazil-national.
- **Validação:** o nfse-lite valida toda DPS contra o XSD antes de assinar. No nfse-brazil-national, o XSD (com `xmllint` nativo) roda só sob demanda: o `issueNfse` não chama.
- A consulta do nfse-lite devolve o XML da NFS-e, e não um objeto. Para ler campos, use o seu parser de XML de sempre.

## nfse-js

Versão analisada: 0.3.0. Trabalha direto com os campos do leiaute 1.01 (`prest`, `toma`, `serv`), assim como o `gerarDps` do nfse-lite. É a migração mais curta.

```js
import { createDps, decimal, decimal2v2, serializeDps } from 'nfse-js/core';
import { createPkcs12Signer, signDpsXml } from 'nfse-js/signing';
import { createNodeHttpTransport, createSefinClient, gzipBase64XmlJsonPayload } from 'nfse-js/transport';

const signer = createPkcs12Signer(new Uint8Array(pfx), { password: senha });
const xml = await signDpsXml(serializeDps(createDps({ infDPS })), signer);
const sefin = createSefinClient({ environment: 'restricted-production', transport: createNodeHttpTransport({ tls: { pfx, passphrase: senha } }) });
const r = await sefin.submitDps(gzipBase64XmlJsonPayload(xml, 'dpsXmlGZipB64'));
// r.payload.kind === 'success' → r.payload.raw.chaveAcesso
```

O caminho mais curto é manter o seu objeto `infDPS`:

- **Ficar na 1.01:** passe o mesmo objeto para `gerarDps('1.01', infDPS, { certificado })` e crie o cliente com `criarClienteSefin({ certificado, ambiente: 'producaoRestrita', versao: '1.01' })`.
- **Ir para a 1.02:** acrescente `finNFSe: '0'` (NFS-e regular) e `indDest: '0'` (o destinatário é o tomador), que a 1.02 exige, e use `gerarDps('1.02', ...)`. Ou troque a montagem pelo `montarDps`, que preenche esses campos sozinho.

| nfse-js | nfse-lite |
|---|---|
| `createPkcs12Signer(pfx, { password })` | `carregarCertificado({ pfx, senha })` |
| `serializeDps(createDps(...))` + `signDpsXml` | `gerarDps(versao, infDPS, { certificado })` |
| `decimal('1000.00')`, `decimal2v2('6.00')` | texto direto: `'1000.00'`, `'6.00'` |
| `createSefinClient({ environment: 'restricted-production', transport })` | `criarClienteSefin({ certificado, ambiente: 'producaoRestrita' })` |
| `submitDps(gzipBase64XmlJsonPayload(xml, ...))` | `sefin.emitir(xml)` (compacta sozinho) |
| `payload.kind !== 'success'` | `ErroSefin` / `ErroComunicacao` lançados |
| `getNfse(chave)` | `sefin.consultarNfse(chave)` |
| `createEventRequest` + `signEventRequestXml` + `registerEvent` | `gerarPedidoEvento` + `sefin.registrarEvento` |

A validação XSD do nfse-js é opcional (`xmllint-wasm`). No nfse-lite, ela é sempre feita, com o validador gerado dos XSDs.

## @useinvio/nfse-sdk

Versão analisada: 3.3.1. Gera a DPS 1.01 e valida com `libxml2-wasm`.

```js
import { gzipBase64, NfseCertificate, prepararNota } from '@useinvio/nfse-sdk';

const cert = NfseCertificate.fromPfx(pfx, senha);
const { signedXml } = prepararNota(
  {
    ambiente: 'restrita',
    prestador: { cnpj, cLocEmi, serie, opSimpNac, regApTribSN, regEspTrib },
    servico: { cTribNac, xDescServ, cLocPrestacao, cNBS },
    emissao: {
      nDPS, dhEmi, dCompet,
      valores: { vServ: '1000.00' },
      tributacaoMunicipal: { tribISSQN, tpRetISSQN },
      totTrib: { pTotTribSN: '6.00' },
      tomador: { CNPJ, xNome, email, end: { endNac: { cMun, CEP }, xLgr, nro, xBairro } },
    },
  },
  cert,
  { ambiente: 'restrita' },
);
```

| @useinvio/nfse-sdk | nfse-lite (`montarDps`) |
|---|---|
| `ambiente: 'restrita'` | `ambiente: 'producaoRestrita'` |
| `prestador.cLocEmi` | `prestador.municipio` |
| `prestador.serie`, `emissao.nDPS` | `serie`, `numero` |
| `emissao.dhEmi`, `emissao.dCompet` | `emissao` (Date), `competencia`, ambos com padrão |
| `servico.xDescServ`, `servico.cLocPrestacao` | `servico.descricao`, `servico.municipioPrestacao` |
| `emissao.valores.vServ` | `valores.servico` |
| `emissao.tributacaoMunicipal.{tribISSQN, tpRetISSQN}` | `valores.issqn.{tributacao, retencao}` |
| `emissao.totTrib` | `valores.totalTributos` |
| `emissao.tomador.{CNPJ, xNome}` | `tomador.{cnpj, nome}` |
| `emissao.tomador.end.endNac.{cMun, CEP}`, `xLgr`, `nro`, `xBairro` | `tomador.endereco.{municipio, cep, logradouro, numero, bairro}` |

| @useinvio/nfse-sdk | nfse-lite |
|---|---|
| `NfseCertificate.fromPfx(pfx, senha)` | `carregarCertificado({ pfx, senha })` |
| `prepararNota(...).signedXml` | `gerarDps('1.02', montarDps(...), { certificado })` |
| `gzipBase64(xml)` | `compactar(xml)` (ou deixe o `sefin.emitir` compactar) |

Na versão analisada, o endereço da SEFIN é fixo no código do @useinvio/nfse-sdk. No nfse-lite, `criarClienteSefin` aceita `url` e `ca`, o que permite apontar para o [simulador](/ferramentas/simulador/) nos testes.
