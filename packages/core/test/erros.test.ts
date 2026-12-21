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
  const cat = JSON.parse(brotliDecompressSync(Buffer.from(dados, 'base64')).toString('utf8')) as Record<string, unknown[][]>;
  const campos = Object.entries(cat).flatMap(([c, vs]) => vs.flatMap((e) => (e.slice(5) as string[]).map((x) => `${c} ${x}`)));
  const ruins = campos.filter((x) => !resolverCaminho([v102, v101], x.split(' ')[1]!));
  // Os que sobram são erros da própria planilha, listados na saída do gerador.
  assert.ok(campos.length > 600, `${campos.length} campos`);
  assert.ok(ruins.length <= 5, `campos que não existem: ${ruins.join(', ')}`);
  assert.ok(!campos.some((x) => / DPS\.infDPS\./.test(x)), 'caminhos a partir do elemento assinado');
});

test('código com significados diferentes na DPS e no evento: variante pelo contexto', async () => {
  const dps = await explicarErro('E0854');
  assert.equal(dps!.documento, 'dps');
  assert.deepEqual(dps!.campos, ['infDPS.IBSCBS']);
  assert.deepEqual(dps!.outras?.map((o) => o.campos), [['infPedReg.e105104']]);
  const ev = await explicarErro('E0854', { documento: 'evento' });
  assert.deepEqual(ev!.campos, ['infPedReg.e105104']);
  assert.ok(!ev!.campos.includes('infDPS.IBSCBS'));
  // Assinatura: cada documento aponta a sua.
  assert.deepEqual((await explicarErro('E0714'))!.campos, ['DPS.Signature']);
  assert.deepEqual((await explicarErro('E0714', { documento: 'evento' }))!.campos, ['pedRegEvento.Signature']);
});

test('explicarErros tira o documento da operação do ErroSefin', async () => {
  const evento = new ErroSefin('registro de evento', 400, [{ codigo: 'E0854', descricao: '' }], '');
  assert.equal(evento.operacao, 'registro de evento');
  assert.deepEqual((await explicarErros(evento))[0]!.info?.campos, ['infPedReg.e105104']);
  const emissao = new ErroSefin('emissão', 400, [{ codigo: 'E0854', descricao: '' }], '');
  assert.deepEqual((await explicarErros(emissao))[0]!.info?.campos, ['infDPS.IBSCBS']);
});

test('campos que mudam entre leiautes: variante pela versão', async () => {
  const v101 = await explicarErro('E0435', { documento: 'dps', versao: '1.01' });
  const v102 = await explicarErro('E0435', { documento: 'dps', versao: '1.02' });
  assert.deepEqual(v101!.versoes, ['1.01']);
  assert.deepEqual(v102!.versoes, ['1.02']);
  assert.notDeepEqual(v101!.campos, v102!.campos);
});

test('mensagem da versão pedida quando difere entre leiautes', async () => {
  const cat = JSON.parse(brotliDecompressSync(Buffer.from(dados, 'base64')).toString('utf8')) as Record<string, [string, string | 0][]>;
  const [codigo, vs] = Object.entries(cat).find(([, vs]) => vs.length === 1 && vs[0]![1])!;
  assert.equal((await explicarErro(codigo, { versao: '1.01' }))!.mensagem, vs[0]![1]);
  assert.equal((await explicarErro(codigo, { versao: '1.02' }))!.mensagem, vs[0]![0]);
  assert.equal((await explicarErro(codigo))!.mensagem101, vs[0]![1]);
});

test('leitor de xlsx: abas e células na coluna certa', () => {
  const arq = join(import.meta.dirname, '..', '..', '..', 'spec', 'anexos', 'anexo-i-sefin-adn-dps-nfse-snnfse-v1-02-20261210.xlsx');
  const abas = lerXlsx(readFileSync(arq));
  const rn = abas.find((a) => a.nome === 'RN_RECEP_DPS')!;
  assert.deepEqual(rn.linhas[0], ['#', 'REGRAS DE NEGÓCIO', '', 'APLIC.', 'EFEITO', 'CÓD. ERRO', 'MSG. ERRO', 'NOTAS EXPLICATIVAS']);
  assert.ok(abas.some((a) => a.nome === 'RN DPS_NFS-e 1.02'));
  assert.equal(abas.find((a) => a.nome === 'RN DPS_NFS-e 1.02')!.linhas.find((l) => l.includes('E0014'))?.[7], 'E0014');
});
