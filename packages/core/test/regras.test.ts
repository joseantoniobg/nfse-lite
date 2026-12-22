import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { E0855, exigeIBSCBS, exigeIBSCBSNaDps, OBRIGATORIEDADE_IBSCBS, regraEm } from '../src/regras/index.ts';
import { lerXlsx } from '../../../tools/xlsx.ts';

const caso = (competencia: string, cTribNac: string, opSimpNac: '1' | '2' | '3', extra: { plataformaDigital?: boolean; legislacaoEm?: string } = {}) =>
  exigeIBSCBS({ competencia, cTribNac, opSimpNac, ...extra });

test('regime normal: serviços gerais da LC 116 desde 01/10/2026 (alínea d)', () => {
  const antes = caso('2026-09-30', '010101', '1');
  assert.equal(antes.exigido, false);
  assert.equal(antes.recusaSemGrupo, false);
  const d = caso('2026-10-01', '01.01.01', '1');
  assert.equal(d.exigido, true);
  assert.equal(d.desde, '2026-10-01');
  assert.equal(d.hipotese.id, 'lc116-geral');
  assert.equal(d.hipotese.dispositivo, 'art. 1º, III, d');
  assert.equal(d.regra.versao, 2);
  assert.match(d.motivo, /^Exigido: .*01\/10\/2026.*Ato Conjunto RFB\/CGIBS nº 7\/2026/);
});

test('regime normal: alíneas a, b e c ficam para 01/03/2027 pelo Ato 7, mas a SEFIN recusa sem o grupo (E0855)', () => {
  for (const cTribNac of ['010301', '010302', '010501', '010901', '010902', '160101', '160104']) {
    const r = caso('2026-12-22', cTribNac, '1');
    assert.equal(r.exigido, false, cTribNac);
    assert.equal(r.desde, '2027-03-01', cTribNac);
    assert.equal(r.recusaSemGrupo, true, cTribNac);
    assert.match(r.motivo, /E0855/);
    assert.equal(caso('2027-03-01', cTribNac, '1').exigido, true, cTribNac);
  }
  // 1.04 (elaboração de programas) não está na alínea b.
  assert.equal(caso('2026-12-22', '010401', '1').hipotese.id, 'lc116-geral');
  const plataforma = caso('2027-02-28', '010101', '1', { plataformaDigital: true });
  assert.equal(plataforma.hipotese.id, 'plataforma-digital');
  assert.equal(plataforma.exigido, false);
  assert.equal(caso('2027-03-01', '990301', '1', { plataformaDigital: true }).exigido, true);
});

test('novos fatos geradores (99.xx) em 01/01/2027, em qualquer regime', () => {
  const esperado: [string, string][] = [
    ['990201', 'bens-imateriais'],
    ['990301', 'locacao'],
    ['990305', 'locacao'],
    ['990401', 'locacao'],
    ['990501', 'condominio'],
    ['990101', 'demais-servicos'],
  ];
  for (const opSimpNac of ['1', '2', '3'] as const) {
    for (const [cTribNac, id] of esperado) {
      const antes = caso('2026-12-31', cTribNac, opSimpNac);
      assert.equal(antes.hipotese.id, id);
      assert.equal(antes.exigido, false);
      assert.equal(antes.recusaSemGrupo, opSimpNac === '1', 'E0855 só no regime normal');
      assert.equal(caso('2027-01-01', cTribNac, opSimpNac).exigido, true);
    }
  }
});

test('Simples Nacional (MEI e ME/EPP): 01/01/2027 nas alíneas d a h e 01/03/2027 nas demais (§ 1º)', () => {
  for (const opSimpNac of ['2', '3'] as const) {
    const geral = caso('2026-12-22', '010101', opSimpNac);
    assert.equal(geral.exigido, false);
    assert.equal(geral.recusaSemGrupo, false, 'autorizada sem o grupo na produção restrita em 22/12/2026 (ME/EPP)');
    assert.equal(geral.desde, '2027-01-01');
    assert.equal(geral.hipotese.dispositivo, 'art. 1º, § 1º, I (art. 1º, III, d)');
    assert.equal(caso('2027-01-01', '010101', opSimpNac).exigido, true);

    const software = caso('2027-02-28', '010501', opSimpNac);
    assert.equal(software.exigido, false);
    assert.equal(software.desde, '2027-03-01');
    assert.equal(software.hipotese.dispositivo, 'art. 1º, § 1º, II (art. 1º, III, b)');
    assert.equal(caso('2027-03-01', '010501', opSimpNac).recusaSemGrupo, true);
  }
});

test('legislacaoEm lê a versão anterior: no Ato 4 o Simples começava em 01/01/2027 e as alíneas a a c e e a h em 01/12/2026', () => {
  const ato4 = { legislacaoEm: '2026-11-12' };
  assert.equal(regraEm('2026-11-12').versao, 1);
  assert.equal(regraEm('2026-11-13').versao, 2);
  assert.equal(regraEm().versao, OBRIGATORIEDADE_IBSCBS.at(-1)!.versao);
  assert.equal(caso('2026-12-01', '990301', '1', ato4).exigido, true);
  assert.equal(caso('2026-12-01', '990301', '1').exigido, false);
  assert.equal(caso('2026-12-01', '010501', '1', ato4).exigido, true);
  assert.equal(caso('2027-01-01', '010501', '3', ato4).exigido, true);
  assert.equal(caso('2027-01-01', '010501', '3').exigido, false);
  assert.equal(caso('2026-10-01', '010101', '1', ato4).exigido, true);
  assert.throws(() => regraEm('2026-07-30'), /não há regra de obrigatoriedade do IBS\/CBS publicada até 30\/07\/2026/);
});

test('atalho pela infDPS', () => {
  const infDPS = { dCompet: '2026-12-22', prest: { regTrib: { opSimpNac: '3' } }, serv: { cServ: { cTribNac: '010101' } } };
  const r = exigeIBSCBSNaDps(infDPS);
  assert.equal(r.exigido, false);
  assert.equal(r.desde, '2027-01-01');
  assert.equal(exigeIBSCBSNaDps(infDPS, { plataformaDigital: true }).desde, '2027-03-01');
});

test('entradas inválidas', () => {
  assert.throws(() => caso('2026-02-30', '010101', '1'), /competencia deve ser uma data AAAA-MM-DD válida/);
  assert.throws(() => caso('22/12/2026', '010101', '1'), /competencia/);
  assert.throws(() => caso('2026-12-22', '0101', '1'), /cTribNac deve ter 6 dígitos/);
  assert.throws(() => caso('2026-12-22', '450101', '1'), /fora da lista nacional/);
  assert.throws(() => caso('2026-12-22', '000101', '1'), /fora da lista nacional/);
  assert.throws(() => exigeIBSCBS({ competencia: '2026-12-22', cTribNac: '010101', opSimpNac: '4' as '1' }), /opSimpNac deve ser 1, 2 ou 3/);
  assert.throws(() => caso('2026-12-22', '010101', '1', { legislacaoEm: '2026-13-01' }), /legislacaoEm/);
});

test('toda versão decide todo regime e todo item da lista, com datas válidas e publicação em ordem', () => {
  const itens = [...Array.from({ length: 40 }, (_, i) => String(i + 1).padStart(2, '0')), '99'];
  let anterior = '';
  for (const r of OBRIGATORIEDADE_IBSCBS) {
    assert.ok(r.publicacao > anterior, 'publicações em ordem');
    anterior = r.publicacao;
    assert.match(r.link, /^https:\/\/www\.cgibs\.gov\.br\//);
    for (const h of r.hipoteses) assert.ok(h.desde && !Number.isNaN(Date.parse(h.desde)), h.id);
    for (const opSimpNac of ['1', '2', '3'] as const)
      for (const item of itens)
        for (const plataformaDigital of [false, true]) {
          const d = caso('2027-06-01', `${item}0101`, opSimpNac, { plataformaDigital, legislacaoEm: r.publicacao });
          assert.equal(d.regra.versao, r.versao);
          assert.equal(d.exigido, true, 'em 06/2027 tudo já é exigido');
        }
  }
});

test('o Anexo I 1.02 versionado ainda traz a E0855 de 01/10/2026 e os códigos 99.xx usados nas hipóteses', () => {
  const anexo = join(import.meta.dirname, '../../../spec/anexos/anexo-i-sefin-adn-dps-nfse-snnfse-v1-02-20261210.xlsx');
  const texto = lerXlsx(readFileSync(anexo))
    .flatMap((p) => p.linhas.map((l) => l.join(' | ')))
    .join('\n');
  const linha = texto.split('\n').find((l) => l.includes(E0855.codigo));
  assert.ok(linha);
  assert.match(linha, /obrigatório declarar informações de IBS\/CBS quando a data de competência for igual ou posterior a 01\/10\/2026/);
  for (const c of ['99.02.01', '99.03.01', '99.03.05', '99.04.01', '99.05.01']) assert.ok(texto.includes(c), c);
});
