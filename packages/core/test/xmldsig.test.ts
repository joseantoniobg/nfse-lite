import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { hash, verify } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarCertificado } from '../src/cert/index.ts';
import { assinarDocumento, DSIG_NS } from '../src/sign/xmldsig.ts';
import { escapeAttr, escapeText, group, leaf } from '../src/xml/writer.ts';

const NS = 'http://www.sped.fazenda.gov.br/nfse';
const fixtures = join(import.meta.dirname, 'fixtures', 'generated');

async function assinante() {
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  return carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
}

const TEXTO_DIFICIL = `Serviço "especial" & <urgente> — 'aspas' ção\r\nlinha 2\tfim`;

function infDps(descricao = TEXTO_DIFICIL): string {
  return (
    `<infDPS Id="DPS355030821234567800019500900000000000000001">` +
    leaf('tpAmb', '2') +
    group('serv', group('cServ', leaf('cTribNac', '010101'), leaf('xDescServ', descricao))) +
    leaf('vazio', '') +
    leaf('nulo', null) +
    group('grupoVazio', leaf('x', undefined)) +
    `</infDPS>`
  );
}

test('escapes seguem o C14N', () => {
  assert.equal(escapeText(`a & b < c > d " e ' f\r`), `a &amp; b &lt; c &gt; d " e ' f&#xD;`);
  assert.equal(escapeAttr(`a & b < c > d " e\t\n\r`), `a &amp; b &lt; c > d &quot; e&#x9;&#xA;&#xD;`);
  assert.equal(escapeText('sem nada'), 'sem nada');
});

test('campos vazios e grupos sem filhos são omitidos', () => {
  const xml = infDps('x');
  assert.doesNotMatch(xml, /vazio|nulo|grupoVazio/);
});

test('recusa caracteres de controle', () => {
  assert.throws(() => leaf('x', 'a\u0001b'), RangeError);
});

test('a assinatura confere: digest do elemento canônico e RSA sobre o SignedInfo', async () => {
  const cert = await assinante();
  for (const alg of ['sha1', 'sha256'] as const) {
    const elemento = infDps();
    const xml = assinarDocumento({ raiz: 'DPS', namespace: NS, atributos: { versao: '1.02' }, elemento }, cert, alg);

    const digest = /<DigestValue>([^<]+)<\/DigestValue>/.exec(xml)![1];
    const canonico = elemento.replace('<infDPS ', `<infDPS xmlns="${NS}" `);
    assert.equal(digest, hash(alg, canonico, 'base64'));

    const signedInfo = /<SignedInfo>(.*?)<\/SignedInfo>/s.exec(xml)![1];
    const valor = Buffer.from(/<SignatureValue>([^<]+)</.exec(xml)![1]!, 'base64');
    const ok = verify(alg, Buffer.from(`<SignedInfo xmlns="${DSIG_NS}">${signedInfo}</SignedInfo>`), cert.certificado.publicKey, valor);
    assert.ok(ok, `assinatura ${alg} não confere`);
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?><DPS xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse" versao="1\.02"><infDPS /);
    assert.doesNotMatch(xml, /<ds:/, 'sem prefixo de namespace (E1228)');
  }
});

test('o padrão é RSA-SHA256; SHA-1 só quando pedido', async () => {
  const cert = await assinante();
  const doc = () => ({ raiz: 'DPS', namespace: NS, atributos: { versao: '1.02' }, elemento: infDps() });
  const padrao = assinarDocumento(doc(), cert);
  assert.match(padrao, /xmldsig-more#rsa-sha256/);
  assert.match(padrao, /xmlenc#sha256/);
  assert.match(assinarDocumento(doc(), cert, 'sha1'), /xmldsig#rsa-sha1/);
});

test('recusa algoritmo desconhecido', async () => {
  const cert = await assinante();
  assert.throws(
    () => assinarDocumento({ raiz: 'DPS', namespace: NS, atributos: {}, elemento: infDps() }, cert, 'md5' as 'sha1'),
    RangeError,
  );
});

// Referência independente: o documento gerado já deve ser a própria forma
// canônica (C14N 1.0) que o libxml2 calcula.
let temXmllint = true;
try {
  execFileSync('xmllint', ['--version'], { stdio: 'ignore' });
} catch {
  temXmllint = false;
}

test('o documento gerado já é a forma canônica (xmllint --c14n)', { skip: !temXmllint && 'xmllint ausente' }, async () => {
  const cert = await assinante();
  const xml = assinarDocumento({ raiz: 'DPS', namespace: NS, atributos: { versao: '1.02' }, elemento: infDps() }, cert);
  const arquivo = join(mkdtempSync(join(tmpdir(), 'nfse-lite-')), 'dps.xml');
  writeFileSync(arquivo, xml);
  const canonico = execFileSync('xmllint', ['--c14n', arquivo], { encoding: 'utf8' });
  assert.equal(canonico, xml.replace(/^<\?xml[^>]*\?>/, ''));
});
