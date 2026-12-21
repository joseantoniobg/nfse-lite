import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarCertificado } from '../src/cert/index.ts';
import { ErroValidacao, gerarDps, gerarPedidoEvento, idDps, leiaute, type V102 } from '../src/dps/index.ts';
import { dpsExportacao } from './exemplos.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
const XSD = join(import.meta.dirname, '..', '..', '..', 'spec', 'xsd');

async function cert() {
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  return carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
}

let temXmllint = true;
try {
  execFileSync('xmllint', ['--version'], { stdio: 'ignore' });
} catch {
  temXmllint = false;
}

function xmllint(xsd: string, xml: string): string {
  const f = join(mkdtempSync(join(tmpdir(), 'nfse-lite-dps-')), 'doc.xml');
  writeFileSync(f, xml);
  try {
    return execFileSync('xmllint', ['--noout', '--schema', xsd, f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || 'validates';
  } catch (err) {
    return String((err as { stderr?: string }).stderr);
  }
}

test('idDps monta as 45 posições', () => {
  const id = idDps({ municipio: '3550308', inscricao: '12.345.678/0001-95', serie: 900, numero: 1 });
  assert.equal(id, 'DPS355030821234567800019500900000000000000001');
  assert.equal(id.length, 45);
  assert.equal(idDps({ municipio: '3550308', inscricao: '123.456.789-09', serie: '1', numero: '42' }).slice(10, 11), '1');
  assert.throws(() => idDps({ municipio: '35503', inscricao: '12345678000195', serie: 1, numero: 1 }), RangeError);
  assert.throws(() => idDps({ municipio: '3550308', inscricao: '123', serie: 1, numero: 1 }), RangeError);
  assert.throws(() => idDps({ municipio: '3550308', inscricao: '12345678000195', serie: 123456, numero: 1 }), RangeError);
});

test('gerarDps: valida, monta e assina (v1.02)', { skip: !temXmllint && 'xmllint ausente' }, async () => {
  const xml = await gerarDps('1.02', dpsExportacao, { certificado: await cert() });
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?><DPS xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse" versao="1\.02"><infDPS Id=/);
  assert.match(xml, /<\/infDPS><Signature xmlns="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#">/);
  assert.match(xmllint(join(XSD, '1.02', 'DPS_v1.02.xsd'), xml), /validates/);
});

test('gerarDps: recusa DPS fora do leiaute antes de assinar', async () => {
  const errada = { ...dpsExportacao, tpAmb: '9' } as unknown as V102.TCInfDPS;
  await assert.rejects(gerarDps('1.02', errada, { certificado: await cert() }), (err: unknown) => {
    assert.ok(err instanceof ErroValidacao);
    assert.equal(err.erros[0]?.caminho, 'infDPS.tpAmb');
    return true;
  });
});

test('gerarPedidoEvento: cancelamento v1.02 válido no XSD', { skip: !temXmllint && 'xmllint ausente' }, async () => {
  // Chave fictícia no formato do leiaute (município 3550308, CNPJ de teste).
  const chave = '355030822123456780001950000000000001261200000SIMU0';
  const xml = await gerarPedidoEvento(
    '1.02',
    {
      Id: `PRE${chave}101101`,
      tpAmb: '2',
      verAplic: 'nfse-lite-teste',
      dhEvento: '2026-12-21T18:00:00-03:00',
      CNPJAutor: '12345678000195',
      chNFSe: chave,
      e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Erro na emissão da nota de teste.' },
    },
    { certificado: await cert(), algoritmo: 'sha256' },
  );
  assert.match(xmllint(join(XSD, '1.02', 'pedRegEvento_v1.02.xsd'), xml), /validates/);
});

test('leiaute desconhecido falha com mensagem clara', async () => {
  await assert.rejects(leiaute('9.99' as '1.02'), /versão de leiaute desconhecida: 9\.99/);
});

test('o descritor de cada versão é carregado uma vez', async () => {
  assert.equal(await leiaute('1.02'), await leiaute('1.02'));
  assert.equal((await leiaute('1.01')).versao, '1.01');
});
