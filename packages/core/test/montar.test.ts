import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarCertificado } from '../src/cert/index.ts';
import { ErroValidacao, gerarDps } from '../src/dps/index.ts';
import { montarDps, type DadosDps } from '../src/dps/montar.ts';
import { dpsExportacao } from './exemplos.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
const XSD = join(import.meta.dirname, '..', '..', '..', 'spec', 'xsd', '1.02', 'DPS_v1.02.xsd');
let temXmllint = true;
try {
  execFileSync('xmllint', ['--version'], { stdio: 'ignore' });
} catch {
  temXmllint = false;
}

const semUndefined = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const EMISSAO = new Date('2026-12-21T21:00:00Z'); // 18:00 em Brasília

/** Serviço nacional de ME/EPP (dados fictícios). */
const nacional = (extra: Partial<DadosDps> = {}): DadosDps => ({
  ambiente: 'producaoRestrita',
  prestador: { cnpj: '12.345.678/0001-95', im: '12345', municipio: '3550308', opSimpNac: '3' },
  tomador: {
    cnpj: '11.222.333/0001-81',
    nome: 'Cliente Fictício Ltda',
    endereco: { municipio: '3550308', cep: '01001-000', logradouro: 'Praça da Sé', numero: '1', bairro: 'Sé' },
    email: 'financeiro@example.com',
  },
  serie: 900,
  numero: 7,
  servico: { cTribNac: '01.01.01', cNBS: '1.1502.20.00', descricao: 'Desenvolvimento de software sob encomenda.' },
  valores: { servico: 1500 },
  emissao: EMISSAO,
  ...extra,
});

function erros(f: () => unknown): string[] {
  try {
    f();
  } catch (e) {
    assert.ok(e instanceof ErroValidacao, String(e));
    return e.erros.map((x) => `${x.caminho}: ${x.mensagem}`);
  }
  assert.fail('esperava ErroValidacao');
}

test('reproduz a DPS de exportação de exemplo, campo a campo', () => {
  const infDPS = montarDps({
    ambiente: 'producaoRestrita',
    prestador: { cnpj: '12345678000195', im: '12345', municipio: '3550308', opSimpNac: '3' },
    tomador: {
      nif: '123456789',
      nome: 'TEST CLIENT INC',
      endereco: { pais: 'US', codigoPostal: '10001', cidade: 'New York', estado: 'NY', logradouro: 'Test Street', numero: '1', bairro: 'NI' },
    },
    serie: '900',
    numero: 1,
    servico: {
      cTribNac: '010101',
      cNBS: '115022000',
      descricao: 'Desenvolvimento de software sob encomenda & "suporte" <mensal>.',
      comExt: dpsExportacao.serv.comExt!,
    },
    valores: { servico: '5000.00', issqn: { tributacao: '3', paisResultado: 'US' }, totalTributos: { pTotTribSN: '2.00' } },
    ibscbs: { valores: { trib: { CST: '410', cClassTrib: '410004' } } },
    emissao: EMISSAO,
    versaoAplicativo: 'nfse-lite-teste',
  });
  assert.deepEqual(semUndefined(infDPS), semUndefined(dpsExportacao));
});

test('serviço nacional do Simples sem o grupo IBS/CBS em 12/2026: monta, valida e assina', { skip: !temXmllint && 'xmllint ausente' }, async () => {
  const infDPS = montarDps(nacional());
  assert.equal(infDPS.Id, 'DPS355030821234567800019500900000000000000007');
  assert.equal(infDPS.dhEmi, '2026-12-21T18:00:00-03:00');
  assert.equal(infDPS.dCompet, '2026-12-21');
  assert.deepEqual(infDPS.prest.regTrib, { opSimpNac: '3', regApTribSN: '1', regEspTrib: '0' });
  assert.equal(infDPS.valores.vServPrest.vServ, '1500.00');
  assert.equal(infDPS.serv.cServ.cTribNac, '010101');
  assert.equal(infDPS.serv.cServ.cNBS, '115022000');
  assert.equal(infDPS.IBSCBS, undefined);

  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  const certificado = await carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
  const xml = await gerarDps('1.02', infDPS, { certificado });
  const f = join(mkdtempSync(join(tmpdir(), 'nfse-lite-montar-')), 'dps.xml');
  writeFileSync(f, xml);
  assert.match(execFileSync('xmllint', ['--noout', '--schema', XSD, f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || 'validates', /validates/);
});

test('regime normal sem o grupo IBS/CBS desde 01/10/2026: recusa antes de enviar (E0855)', () => {
  const normal = (competencia: string) =>
    nacional({ prestador: { cnpj: '12345678000195', municipio: '3550308', opSimpNac: '1' }, competencia });
  const [msg] = erros(() => montarDps(normal('2026-12-01')));
  assert.match(msg!, /^infDPS\.IBSCBS: informe o grupo IBS\/CBS\. Exigido: .*01\/10\/2026/);
  // Antes de 01/10/2026 passa sem o grupo.
  assert.equal(montarDps(normal('2026-09-30')).IBSCBS, undefined);
  // Com o grupo resumido, passa e monta o grupo do leiaute.
  const ok = montarDps({ ...normal('2026-12-01'), ibscbs: { cst: '000', cClassTrib: '000001', cIndOp: '100301' } });
  assert.deepEqual(semUndefined(ok.IBSCBS), { cIndOp: '100301', valores: { trib: { CST: '000', cClassTrib: '000001' } } });
});

test('Simples a partir de 01/01/2027 e locação (99.03) a partir de 01/01/2027 em qualquer regime', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-10T12:00:00Z') });
  assert.match(erros(() => montarDps(nacional({ emissao: new Date('2027-01-05T12:00:00Z') })))[0]!, /infDPS\.IBSCBS/);
  assert.match(
    erros(() => montarDps(nacional({ emissao: new Date('2027-01-05T12:00:00Z'), servico: { cTribNac: '990301', cNBS: '110021000', descricao: 'Aluguel' } })))[0]!,
    /locação/,
  );
  // Plataforma digital fica para 01/03/2027.
  assert.doesNotThrow(() => montarDps(nacional({ emissao: new Date('2026-12-21T12:00:00Z'), plataformaDigital: true })));
});

test('junta todos os problemas num ErroValidacao só', () => {
  const lista = erros(() =>
    montarDps({
      ...nacional(),
      prestador: { cnpj: '12345678000195', cpf: '12345678909', municipio: '3550308', opSimpNac: '2', regApTribSN: '1', regEspTrib: '1' },
      tomador: { cnpj: '12.345.678/0001-95', nome: 'Eu mesmo' },
      valores: { servico: 1.005, descontoIncondicionado: '10,00', issqn: { tributacao: '3' } },
      competencia: '2026-12-22',
      ibscbs: { cst: '000', cClassTrib: '000001' },
      servico: { cTribNac: '010101', descricao: 'x' },
    }),
  );
  const esperados = [
    /^infDPS\.prest: informe o cnpj ou o cpf/,
    /^infDPS\.prest\.regTrib\.regApTribSN: .*E0162/,
    /^infDPS\.prest\.regTrib\.regEspTrib: .*E0174/,
    /^infDPS\.toma: .*E0202/,
    /^infDPS\.dCompet: a competência não pode ser posterior à data de emissão$/,
    /^infDPS\.valores\.trib\.tribMun\.cPaisResult: /,
    /^infDPS\.valores\.vServPrest\.vServ: valor com mais de 2 casas decimais$/,
    /^infDPS\.valores\.vDescCondIncond\.vDescIncond: valor em reais inválido: use/,
    /^infDPS\.serv\.cServ\.cNBS: .*E0322/,
  ];
  for (const r of esperados) assert.ok(lista.some((m) => r.test(m)), `${r} em ${JSON.stringify(lista, null, 1)}`);
  assert.equal(lista.length, esperados.length);
});

test('valores, CPF, tomador estrangeiro sem NIF e local de prestação no exterior', () => {
  const r = montarDps(
    nacional({
      prestador: { cpf: '123.456.789-09', municipio: '3550308', opSimpNac: '2', fone: '(11) 3333-4444' },
      tomador: { semNif: '2', nome: 'Foreign Client', endereco: { pais: 'PT', codigoPostal: '1000-001', cidade: 'Lisboa', estado: 'Lisboa', logradouro: 'Rua Augusta', numero: '1', bairro: 'Baixa' } },
      servico: { cTribNac: '010101', descricao: 'Análise de sistemas', paisPrestacao: 'PT' },
      valores: { servico: 0.1 + 0.2, descontoCondicionado: '5', issqn: { aliquota: 2 } },
    }),
  );
  assert.equal(r.Id.slice(10, 11), '1', 'tipo de inscrição CPF');
  assert.deepEqual(semUndefined(r.prest), { CPF: '12345678909', fone: '1133334444', regTrib: { opSimpNac: '2', regEspTrib: '0' } });
  assert.equal(r.toma!.cNaoNIF, '2');
  assert.deepEqual(r.toma!.end!.endExt, { cPais: 'PT', cEndPost: '1000-001', xCidade: 'Lisboa', xEstProvReg: 'Lisboa' });
  assert.deepEqual(r.serv.locPrest, { cPaisPrestacao: 'PT' });
  assert.equal(r.valores.vServPrest.vServ, '0.30');
  assert.deepEqual(semUndefined(r.valores.vDescCondIncond), { vDescCond: '5.00' });
  assert.deepEqual(semUndefined(r.valores.trib!.tribMun), { tribISSQN: '1', tpRetISSQN: '1', pAliq: '2.00' });
  assert.deepEqual(r.valores.trib!.totTrib, { indTotTrib: '0' });
  assert.equal(r.tpAmb, '2');
  assert.equal(montarDps(nacional({ ambiente: 'producao' })).tpAmb, '1');
});

test('entradas fora do formato viram ErroValidacao com o caminho', () => {
  assert.match(erros(() => montarDps(nacional({ numero: 'abc' })))[0]!, /^infDPS\.Id: número deve ter de 1 a 15 dígitos/);
  assert.deepEqual(erros(() => montarDps(nacional({ servico: { cTribNac: '45.01.01', descricao: 'x' } }))), [
    'infDPS.serv.cServ.cTribNac: cTribNac fora da lista nacional (itens 01 a 40 da LC 116 e 99)',
  ]);
  assert.match(erros(() => montarDps(nacional({ valores: { servico: Number.NaN } })))[0]!, /^infDPS\.valores\.vServPrest\.vServ: valor em reais inválido/);
  assert.throws(() => montarDps(nacional({ emissao: new Date('x') })), /emissao deve ser uma data válida/);
  // cTribNac fora da lista é recusado mesmo com o grupo IBS/CBS informado.
  assert.match(
    erros(() => montarDps(nacional({ servico: { cTribNac: '450101', cNBS: '115022000', descricao: 'x' }, ibscbs: { cst: '000', cClassTrib: '000001' } })))[0]!,
    /^infDPS\.serv\.cServ\.cTribNac: cTribNac fora da lista nacional/,
  );
  // Emissão no futuro: a SEFIN recusa (E0008).
  assert.match(erros(() => montarDps(nacional({ emissao: new Date(Date.now() + 60_000), competencia: '2026-01-01' })))[0]!, /^infDPS\.dhEmi: .*E0008/);
  // Os valores rejeitados não aparecem na mensagem (vão para log).
  const e = erros(() => montarDps(nacional({ valores: { servico: 1234.567, descontoCondicionado: '-98765' }, competencia: '31/12/2026' })));
  assert.deepEqual(e.map((m) => m.split(':')[0]), ['infDPS.valores.vServPrest.vServ', 'infDPS.valores.vDescCondIncond.vDescCond', 'infDPS.dCompet']);
  assert.ok(!/1234|98765|31\/12/.test(e.join()), e.join());
  // Normaliza para 2 casas, como pede o leiaute.
  const r = montarDps(nacional({ valores: { servico: '1500.5', descontoIncondicionado: '007', issqn: { aliquota: '2.5' } } }));
  assert.equal(r.valores.vServPrest.vServ, '1500.50');
  assert.equal(r.valores.vDescCondIncond!.vDescIncond, '7.00');
  assert.equal(r.valores.trib!.tribMun.pAliq, '2.50');
});

test('tomador estrangeiro e retenção do ISSQN (E0242, E0226, E0241, E0264, E0293, E0580, E0583)', () => {
  const ext = { pais: 'US', codigoPostal: '10001', cidade: 'New York', estado: 'NY', logradouro: 'Test Street', numero: '1', bairro: 'NI' };
  // De JavaScript, sem os tipos: endereço faltando e motivo 0.
  const semEndereco = { nif: '123456789', nome: 'X' } as unknown as DadosDps['tomador'];
  assert.match(erros(() => montarDps(nacional({ tomador: semEndereco })))[0]!, /^infDPS\.toma\.end\.endExt: .*E0242/);
  const motivo0 = { semNif: '0', nome: 'X', endereco: ext } as unknown as DadosDps['tomador'];
  assert.match(erros(() => montarDps(nacional({ tomador: motivo0 })))[0]!, /^infDPS\.toma\.cNaoNIF: .*E0226/);
  assert.equal(montarDps(nacional({ tomador: { nif: '123456789', nome: 'X', endereco: ext } })).toma!.NIF, '123456789');
  // Retido pelo tomador: precisa de CNPJ/CPF e endereço nacional.
  const retido = { issqn: { retencao: '2' as const }, servico: 100 };
  assert.match(erros(() => montarDps(nacional({ valores: retido, tomador: { nif: '1', endereco: ext } })))[0]!, /^infDPS\.toma: .*E0241/);
  assert.match(erros(() => montarDps(nacional({ valores: retido, tomador: { cnpj: '11222333000181' } })))[0]!, /E0241/);
  assert.match(erros(() => montarDps(nacional({ valores: retido, tomador: undefined })))[0]!, /E0241/);
  assert.equal(montarDps(nacional({ valores: retido })).valores.trib!.tribMun.tpRetISSQN, '2');
  // Retido pelo intermediário: precisa dele com CNPJ/CPF e endereço nacional.
  const pelaInterm = { issqn: { retencao: '3' as const }, servico: 100 };
  assert.match(erros(() => montarDps(nacional({ valores: pelaInterm })))[0]!, /^infDPS\.interm: .*E0264, E0293/);
  assert.match(erros(() => montarDps(nacional({ valores: pelaInterm, intermediario: { cnpj: '11222333000181' } })))[0]!, /E0293/);
  const endNac = { municipio: '3550308', cep: '01001000', logradouro: 'Rua X', numero: '2', bairro: 'Centro' };
  const comInterm = montarDps(nacional({ valores: pelaInterm, intermediario: { cnpj: '11.222.333/0001-81', nome: 'Intermediária', endereco: endNac } }));
  assert.equal(comInterm.interm!.CNPJ, '11222333000181');
  assert.equal(comInterm.valores.trib!.tribMun.tpRetISSQN, '3');
  // Sem retenção na exportação (E0580) nem para MEI (E0583).
  assert.match(
    erros(() => montarDps(nacional({ valores: { servico: 100, issqn: { tributacao: '3', paisResultado: 'US', retencao: '2' } } }))).join(),
    /E0580/,
  );
  const mei = nacional({ prestador: { cnpj: '12345678000195', municipio: '3550308', opSimpNac: '2' }, valores: retido });
  assert.match(erros(() => montarDps(mei)).join(), /E0583/);
});
