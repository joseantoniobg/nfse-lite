import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createVerify, createSign } from 'node:crypto';
import { join } from 'node:path';
import { carregarCertificado, Pkcs12Error } from '../src/cert/index.ts';

const dir = join(import.meta.dirname, 'fixtures', 'generated');

before(() => {
  if (!existsSync(join(dir, 'manifest.json'))) {
    execFileSync('bash', [join(import.meta.dirname, '..', '..', '..', 'scripts', 'gen-fixtures.sh')], { stdio: 'inherit' });
  }
});

function manifest(): { senha: string; senhaUtf8: string; cnpj: string; cpfResponsavel: string; ecpfCpf: string; fingerprint256: string } {
  return JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
}

function senhaDe(arquivo: string): string {
  const m = manifest();
  if (arquivo.startsWith('senha-vazia')) return '';
  if (arquivo.startsWith('senha-utf8')) return m.senhaUtf8;
  return m.senha;
}

const arquivos = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.pfx')) : [];

test('gera ao menos 15 variações de .pfx', () => {
  const lista = readdirSync(dir).filter((f) => f.endsWith('.pfx'));
  assert.ok(lista.length >= 15, `só ${lista.length} arquivos`);
});

for (const arquivo of arquivos) {
  test(`abre ${arquivo}`, async () => {
    const m = manifest();
    const cert = await carregarCertificado({ arquivo: join(dir, arquivo), senha: senhaDe(arquivo) });
    assert.equal(cert.certificado.fingerprint256, m.fingerprint256);
    assert.equal(cert.cnpj, m.cnpj);
    assert.equal(cert.cpfResponsavel, m.cpfResponsavel);
    assert.equal(cert.cpf, undefined);
    assert.equal(cert.cadeia.length, arquivo === 'sem-cadeia.pfx' ? 0 : 1);
    assert.ok(cert.diasParaVencer() > 300);

    // A chave extraída assina, e o certificado confere a assinatura.
    const dados = Buffer.from('<infDPS Id="DPS123">teste</infDPS>');
    const assinatura = createSign('RSA-SHA256').update(dados).sign(cert.chavePrivada);
    assert.ok(createVerify('RSA-SHA256').update(dados).verify(cert.certificado.publicKey, assinatura));

    const tls = cert.paraTls();
    assert.match(tls.key, /^-----BEGIN PRIVATE KEY-----/);
    assert.equal(tls.cert.match(/BEGIN CERTIFICATE/g)?.length, cert.cadeia.length + 1);
  });

  if (arquivo !== 'tudo-aberto.pfx' && !arquivo.startsWith('senha-vazia')) {
    test(`recusa senha errada em ${arquivo}`, async () => {
      await assert.rejects(
        carregarCertificado({ arquivo: join(dir, arquivo), senha: 'errada' }),
        (err: unknown) => err instanceof Pkcs12Error && err.code === 'senha_incorreta',
      );
    });
  }
}

test('e-CPF: lê o CPF do titular e não tem CNPJ', async () => {
  const m = manifest();
  const cert = await carregarCertificado({ arquivo: join(dir, 'outros', 'ecpf.pfx'), senha: m.senha });
  assert.equal(cert.cpf, m.ecpfCpf);
  assert.equal(cert.cnpj, undefined);
  assert.equal(cert.cpfResponsavel, undefined);
});

test('recusa arquivo que não é PKCS#12', async () => {
  await assert.rejects(
    carregarCertificado({ pfx: Buffer.from('isto não é um pfx'), senha: '' }),
    (err: unknown) => err instanceof Pkcs12Error && err.code === 'formato_invalido',
  );
});

test('recusa PKCS#12 truncado', async () => {
  const bytes = readFileSync(join(dir, 'moderno-aes256-sha256.pfx'));
  await assert.rejects(
    carregarCertificado({ pfx: bytes.subarray(0, bytes.length - 40), senha: manifest().senha }),
    (err: unknown) => err instanceof Pkcs12Error && err.code === 'formato_invalido',
  );
});
