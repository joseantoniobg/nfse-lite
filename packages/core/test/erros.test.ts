import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { explicarErro, explicarErros, totalCodigos } from '../src/erros/index.ts';
import { dados } from '../src/erros/generated/catalogo.ts';
import { ErroSefin } from '../src/sefin/index.ts';
import { schema as v101 } from '../src/schema/generated/v1_01.schema.ts';
import { schema as v102 } from '../src/schema/generated/v1_02.schema.ts';
import { resolverCaminho } from '../../../tools/catalogo-erros/caminhos.ts';
import { lerXlsx } from '../../../tools/xlsx.ts';

test('explica um código das planilhas, com campo e versões', async () => {
  const e = await explicarErro('E0014');
  assert.ok(e);
  assert.match(e.mensagem, /Série, Número, Código do Município Emissor e CNPJ\/CPF/);
  assert.deepEqual(e.versoes, ['1.01', '1.02']);
  assert.equal(e.documento, 'dps');
  assert.ok(e.campos.includes('infDPS.serie'));
});

test('regra que diz mais que a mensagem vem junto', async () => {
  const e = await explicarErro('E0187');
  assert.match(e!.regra!, /cIndOp/);
  assert.deepEqual(e!.campos, ['infDPS.toma']);
  // Documentado só na 1.01, mas a SEFIN devolve também para DPS 1.02.
  assert.deepEqual(e!.versoes, ['1.01']);
});

test('código só observado na API real (fora dos anexos)', async () => {
  const e = await explicarErro('E2400');
  assert.deepEqual(e!.versoes, []);
  assert.match(e!.regra!, /42 dígitos/);
});

test('entrada tolerante e chaves herdadas não vazam', async () => {
  assert.equal((await explicarErro(' e0202 '))?.codigo, 'E0202');
  assert.equal(await explicarErro('E9999'), undefined);
  for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) assert.equal(await explicarErro(k), undefined, k);
  assert.ok((await totalCodigos()) > 590);
});

test('explicarErros enriquece a rejeição da SEFIN', async () => {
  const erro = new ErroSefin('emissão', 400, [{ codigo: 'E0202', descricao: 'x' }, { descricao: 'sem código' }, { codigo: 'E9999', descricao: 'y' }], '');
  const [a, b, c] = await explicarErros(erro);
  assert.deepEqual(a!.info?.campos, ['infDPS.toma.CNPJ']);
  assert.equal(b!.info, undefined);
  assert.equal(c!.info, undefined);
  assert.equal((await explicarErros([{ codigo: 'E1228', descricao: '' }]))[0]!.info?.documento, 'recepcao');
});

test('os campos do catálogo existem no leiaute gerado dos XSDs', () => {
  const cat = JSON.parse(brotliDecompressSync(Buffer.from(dados, 'base64')).toString('utf8')) as Record<string, unknown[]>;
  const campos = Object.entries(cat).flatMap(([c, e]) => (e.slice(5) as string[]).map((x) => `${c} ${x}`));
  const ruins = campos.filter((x) => !resolverCaminho([v102, v101], x.split(' ')[1]!));
  // Os que sobram são erros da própria planilha, listados na saída do gerador.
  assert.ok(campos.length > 600, `${campos.length} campos`);
  assert.ok(ruins.length <= 5, `campos que não existem: ${ruins.join(', ')}`);
  assert.ok(!campos.some((x) => / DPS\.infDPS\./.test(x)), 'caminhos a partir do elemento assinado');
});

test('leitor de xlsx: abas e células na coluna certa', () => {
  const arq = join(import.meta.dirname, '..', '..', '..', 'spec', 'anexos', 'anexo-i-sefin-adn-dps-nfse-snnfse-v1-02-20261210.xlsx');
  const abas = lerXlsx(readFileSync(arq));
  const rn = abas.find((a) => a.nome === 'RN_RECEP_DPS')!;
  assert.deepEqual(rn.linhas[0], ['#', 'REGRAS DE NEGÓCIO', '', 'APLIC.', 'EFEITO', 'CÓD. ERRO', 'MSG. ERRO', 'NOTAS EXPLICATIVAS']);
  assert.ok(abas.some((a) => a.nome === 'RN DPS_NFS-e 1.02'));
  assert.equal(abas.find((a) => a.nome === 'RN DPS_NFS-e 1.02')!.linhas.find((l) => l.includes('E0014'))?.[7], 'E0014');
});
