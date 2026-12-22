import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { carregarCertificado, type CertificadoA1 } from '../src/cert/index.ts';
import { gerarDps, gerarPedidoEvento } from '../src/dps/index.ts';
import { criarClienteSefin, ErroAssinatura, ErroComunicacao, ErroSefin, type ClienteSefin } from '../src/sefin/index.ts';
import { criarClienteAdn } from '../src/adn/index.ts';
import { consertarCodificacao } from '../src/sign/confianca.ts';
import { titularNfseGovBr, verificarAssinatura } from '../src/sign/verificar.ts';
import * as icp from '../src/sign/icp-brasil.ts';
import { dpsExportacao } from './exemplos.ts';
import { iniciarSimulador, type Simulador } from './simulador-sefin.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
let cert: CertificadoA1;
let sim: Simulador;
let cliente: ClienteSefin;
let n = 0;

async function dps(numero = ++n): Promise<string> {
  const Id = dpsExportacao.Id.slice(0, -15) + String(numero).padStart(15, '0');
  return gerarDps('1.02', { ...dpsExportacao, Id, nDPS: String(numero) }, { certificado: cert });
}

before(async () => {
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  cert = await carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
  sim = await iniciarSimulador();
  cliente = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, timeoutMs: 2000, espera: () => 10 });
});
after(async () => {
  cliente.fechar();
  await sim.fechar();
});
beforeEach(() => {
  sim.interceptar = undefined;
});

const ehAssinatura = (enviado: boolean, motivo: RegExp) => (e: unknown) => {
  assert.ok(e instanceof ErroAssinatura, String(e));
  assert.ok(e instanceof ErroComunicacao);
  assert.equal(e.enviado, enviado);
  assert.match(e.motivo, motivo);
  return true;
};

test('NFS-e e eventos do mock saem assinados e conferem', async () => {
  const nota = await cliente.emitir(await dps());
  assert.match(nota.nfseXml, /<\/infNFSe><Signature xmlns="http:\/\/www.w3.org\/2000\/09\/xmldsig#"><SignedInfo><CanonicalizationMethod Algorithm="http:\/\/www.w3.org\/2001\/10\/xml-exc-c14n#WithComments" \/>/);
  assert.ok(await cliente.consultarNfse(nota.chaveAcesso));
  const pedido = await gerarPedidoEvento(
    '1.02',
    { Id: `PRE${nota.chaveAcesso}101101`, tpAmb: '2', verAplic: 'nfse-lite-teste', dhEvento: '2026-12-21T18:00:00-03:00', CNPJAutor: '12345678000195', chNFSe: nota.chaveAcesso, e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Erro na emissão da nota de teste.' } },
    { certificado: cert },
  );
  const ev = await cliente.registrarEvento(nota.chaveAcesso, pedido);
  assert.match(ev.eventoXml, /<\/infEvento><Signature /);
  assert.ok(await cliente.consultarEvento(nota.chaveAcesso, 101101));
});

test('conteúdo alterado no caminho: ErroAssinatura; na emissão, com enviado (a nota existe)', async () => {
  sim.interceptar = (xml) => xml.replace('<cStat>100</cStat>', '<cStat>101</cStat>');
  const xml = await dps();
  await assert.rejects(cliente.emitir(xml), ehAssinatura(true, /digest de <infNFSe> não confere/));
  const dpsRegistrada = await cliente.consultarDps(/Id="(DPS\d{42})"/.exec(xml)![1]!);
  assert.ok(dpsRegistrada, 'a nota foi gerada: por isso enviado = true');
  await assert.rejects(cliente.consultarNfse(dpsRegistrada.chaveAcesso), ehAssinatura(false, /digest/));
  sim.interceptar = undefined;
  assert.ok(await cliente.consultarNfse(dpsRegistrada.chaveAcesso));
});

test('estrutura fora do padrão é recusada (signature wrapping e algoritmos)', async () => {
  const nota = await cliente.emitir(await dps());
  /** Aplica a alteração só no bloco Signature da raiz (depois de </infNFSe>), não na DPS embutida. */
  const sig = (f: (x: string) => string) => (x: string) => x.slice(0, x.indexOf('</infNFSe>')) + f(x.slice(x.indexOf('</infNFSe>')));
  const ataques: [string, (x: string) => string, RegExp][] = [
    ['elemento extra na raiz, fora do que foi assinado', (x) => x.replace('</NFSe>', '<infNFSe Id="NFSoutro"><nNFSe>9</nNFSe></infNFSe></NFSe>'), /<NFSe> fora da estrutura/],
    ['Signature com prefixo ds:', sig((x) => x.replace(/<(\/?)Signature( xmlns)?(="http:\/\/www.w3.org\/2000\/09\/xmldsig#")?>/g, (_m, b, ns, v) => `<${b}ds:Signature${ns ? ' xmlns:ds' + v : ''}>`)), /fora da estrutura/],
    ['Reference para outro Id', sig((x) => x.replace(/<Reference URI="#NFS/, '<Reference URI="#XNFS')), /Reference não aponta/],
    ['RSA-SHA1 no lugar de RSA-SHA256', sig((x) => x.replace('xmldsig-more#rsa-sha256', 'xmldsig#rsa-sha1')), /algoritmo não aceito em <SignatureMethod>/],
    ['segunda Reference', sig((x) => x.replace('</Reference>', '</Reference><Reference URI="#x"/>')), /<SignedInfo> fora da estrutura/],
    ['InclusiveNamespaces na transformação', sig((x) => x.replace(/(<Transform Algorithm="http:\/\/www.w3.org\/2001\/10\/xml-exc-c14n#WithComments") \/>/, '$1><InclusiveNamespaces xmlns="http://www.w3.org/2001/10/xml-exc-c14n#" PrefixList="p"/></Transform>')), /algoritmo não aceito em <Transform>/],
    ['SignatureValue de outra nota', sig((x) => x.replace(/<SignatureValue>[^<]+/, `<SignatureValue>${/<SignatureValue>([^<]+)/.exec(nota.nfseXml.slice(nota.nfseXml.indexOf('</infNFSe>')))![1]}`)), /valor da assinatura não confere/],
    ['XML ilegível', (x) => x.replace('<nNFSe>', '<nNFSe x=1>'), /XML ilegível/],
    // A raiz fica fora da assinatura: versao tem de ser a da DPS assinada, e nada além de xmlns e versao.
    ['versao da raiz trocada', (x) => x.replace('<NFSe versao="1.02"', '<NFSe versao="1.01"'), /versao da raiz \(1.01\) diferente/],
    ['atributo extra na raiz', (x) => x.replace('<NFSe versao="1.02"', '<NFSe versao="1.02" ambiente="producao"'), /atributos não assinados na raiz/],
    // Falha da canonicalização também é ErroAssinatura com enviado, nunca um Error comum.
    ['prefixo sem declaração no conteúdo assinado', (x) => x.replace('<nNFSe>', '<p:nNFSe>').replace('</nNFSe>', '</p:nNFSe>'), /falha ao conferir: prefixo p sem declaração/],
  ];
  for (const [nome, ataque, motivo] of ataques) {
    sim.interceptar = (x) => (x.includes(nota.chaveAcesso) ? x : ataque(x));
    await assert.rejects(cliente.emitir(await dps()), ehAssinatura(true, motivo), nome);
  }
});

test('consulta que devolve outra NFS-e, mesmo assinada de verdade, é recusada', async () => {
  const [a, b] = [await cliente.emitir(await dps()), await cliente.emitir(await dps())];
  sim.interceptar = (xml) => (xml.includes(`NFS${a.chaveAcesso}`) ? b.nfseXml : xml);
  await assert.rejects(cliente.consultarNfse(a.chaveAcesso), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia') && new RegExp(`não é a da chave ${a.chaveAcesso}`).test(e.message));
  sim.interceptar = undefined;
  assert.equal((await cliente.consultarNfse(a.chaveAcesso))!.chaveAcesso, a.chaveAcesso);
});

test('raiz ou titular não confiáveis', async () => {
  // Sem `assinatura`: só a ICP-Brasil vale, e o mock não é ICP-Brasil.
  const padrao = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, tentativas: 1 });
  const titular = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, tentativas: 1, assinatura: { raizes: [sim.ca], titular: () => false } });
  const desligada = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, tentativas: 1, assinatura: false });
  try {
    await assert.rejects(padrao.emitir(await dps()), ehAssinatura(true, /não chega a uma raiz confiável/));
    await assert.rejects(titular.emitir(await dps()), ehAssinatura(true, /titular do certificado não aceito: nfse-lite mock assinatura/));
    // Desligada, a alteração passa (a autenticidade fica só com o TLS).
    sim.interceptar = (xml) => xml.replace('<cStat>100</cStat>', '<cStat>101</cStat>');
    assert.match((await desligada.emitir(await dps())).nfseXml, /<cStat>101<\/cStat>/);
  } finally {
    for (const c of [padrao, titular, desligada]) c.fechar();
  }
});

test('evento consultado chega com dupla codificação UTF-8, como na SEFIN real: o cliente conserta e confere', async () => {
  const original = await cliente.emitir(await dps());
  const numero = ++n;
  const Id = dpsExportacao.Id.slice(0, -15) + String(numero).padStart(15, '0');
  const xml = await gerarDps('1.02', { ...dpsExportacao, Id, nDPS: String(numero), subst: { chSubstda: original.chaveAcesso, cMotivo: '99', xMotivo: 'Substituição de teste.' } }, { certificado: cert });
  const nova = await cliente.substituir(xml);
  assert.match(nova.evento!.eventoXml, /<xDesc>Cancelamento de NFS-e por Substituição<\/xDesc>/);
  assert.equal(consertarCodificacao('SubstituiÃ§Ã£o'), 'Substituição');
  // Texto genuíno em Latin-1 ou já certo não muda.
  for (const s of ['Município', 'Substituição', 'só ASCII', 'Jaraguá — MG']) assert.equal(consertarCodificacao(s), s);
});

test('ADN: documento com assinatura que não confere derruba o lote, com o NSU', async () => {
  const adn = criarClienteAdn({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, tentativas: 1 });
  try {
    await cliente.emitir(await dps());
    const lote = await adn.distribuir(0);
    assert.ok(lote.documentos.length > 0);
    sim.interceptar = (xml) => xml.replace('<ambGer>2</ambGer>', '<ambGer>1</ambGer>');
    await assert.rejects(adn.distribuir(0), (e: unknown) => e instanceof ErroAssinatura && /documento NSU \d+ do ADN/.test(e.message));
  } finally {
    adn.fechar();
  }
});

test('validade da cadeia: agora (resposta nova) ou na data do processamento (documento antigo)', async () => {
  const nota = await cliente.emitir(await dps());
  const confianca = { raizes: [new X509Certificate(sim.caAssinatura)], intermediarias: [], titular: () => true };
  const daquiAMuito = new Date(Date.now() + 400 * 86_400_000); // depois de vencer o certificado do mock (365 dias)
  assert.ok(verificarAssinatura(nota.nfseXml, 'NFSe', 'infNFSe', confianca, { agora: daquiAMuito, naDataDoProcessamento: true }));
  assert.throws(() => verificarAssinatura(nota.nfseXml, 'NFSe', 'infNFSe', confianca, { agora: daquiAMuito }), /fora da validade/);
});

test('titular padrão: ICP-Brasil e CN em *.nfse.gov.br', () => {
  const titular = (subject: string) => titularNfseGovBr({ subject } as X509Certificate);
  assert.ok(titular('C=BR\nO=ICP-Brasil\nOU=Aplicacao A1\nCN=APP10449.PRODUCAORESTRITA.NFSE.GOV.BR'));
  assert.ok(titular('C=BR\nO=ICP-Brasil\nCN=sefin.nfse.gov.br'));
  assert.ok(!titular('C=BR\nO=ICP-Brasil\nCN=nfse.gov.br.exemplo.com'), 'sufixo de outro domínio');
  assert.ok(!titular('C=BR\nO=ICP-Brasil\nCN=APPnfse.gov.br'), 'sem o ponto antes do domínio');
  assert.ok(!titular('C=BR\nO=Outra\nCN=sefin.nfse.gov.br'), 'fora da ICP-Brasil');
  assert.ok(!titular('C=BR\nO=ICP-Brasil\nCN=a.nfse.gov.br\nCN=b.exemplo.com'), 'dois CN');
});

test('âncoras embutidas: a raiz é a ICP-Brasil v5 publicada pelo ITI e as AC da SERPRO descendem dela', () => {
  const [raiz] = icp.RAIZES.map((b) => new X509Certificate(Buffer.from(b, 'base64')));
  const [v4, finalSsl] = icp.INTERMEDIARIAS.map((b) => new X509Certificate(Buffer.from(b, 'base64')));
  assert.equal(raiz!.fingerprint256, 'CA:A5:3F:C6:09:1C:69:51:88:7C:97:6E:37:8F:6E:F8:9A:A6:37:7C:55:D9:7B:64:75:42:2B:71:ED:7E:9B:17');
  assert.ok(v4!.verify(raiz!.publicKey) && v4!.ca);
  assert.ok(finalSsl!.verify(v4!.publicKey) && finalSsl!.ca);
});

// Só local: os XMLs reais da produção restrita ficam em spike-out/ (fora do git). Confere as
// assinaturas de verdade da SEFIN com as âncoras embutidas; imprime só contagens.
const spikeOut = join(import.meta.dirname, '..', '..', '..', 'spike-out');
test('assinaturas reais da SEFIN (spike-out/, só local)', { skip: !existsSync(spikeOut) && 'sem spike-out/' }, () => {
  const b64 = (s: string) => new X509Certificate(Buffer.from(s, 'base64'));
  const confianca = { raizes: icp.RAIZES.map(b64), intermediarias: icp.INTERMEDIARIAS.map(b64), titular: titularNfseGovBr };
  let conferidos = 0;
  for (const f of readdirSync(spikeOut)) {
    const nfse = f.endsWith('.nfse.xml');
    if (!nfse && !f.endsWith('.evento.xml') && !f.endsWith('.e105102.xml')) continue;
    const xml = consertarCodificacao(readFileSync(join(spikeOut, f), 'utf8'));
    if (nfse) verificarAssinatura(xml, 'NFSe', 'infNFSe', confianca);
    else verificarAssinatura(xml, 'evento', 'infEvento', confianca);
    conferidos++;
  }
  assert.ok(conferidos > 0);
});
