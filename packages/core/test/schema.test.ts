import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarCertificado } from '../src/cert/index.ts';
import { schema as v102 } from '../src/schema/generated/v1_02.schema.ts';
import { schema as v101 } from '../src/schema/generated/v1_01.schema.ts';
import { dpsExportacao, dpsExportacao101 } from './exemplos.ts';
import { analisarElemento, elementoAssinado, ErroValidacao, serializarElemento, xsdRegex } from '../src/schema/serialize.ts';
import { assinarDocumento } from '../src/sign/xmldsig.ts';
import { corrigirPadrao } from '../../../tools/xsd-codegen/quirks.ts';
import type { SchemaDef } from '../src/schema/model.ts';

const XSD = join(import.meta.dirname, '..', '..', '..', 'spec', 'xsd');
const fixtures = join(import.meta.dirname, 'fixtures', 'generated');

/** O mesmo infDPS montado à mão, como no spike que a SEFIN autorizou. */
const esperado =
  '<infDPS Id="DPS355030821234567800019500900000000000000001"><tpAmb>2</tpAmb><dhEmi>2026-12-21T18:00:00-03:00</dhEmi>' +
  '<verAplic>nfse-lite-teste</verAplic><serie>900</serie><nDPS>1</nDPS><dCompet>2026-12-21</dCompet><tpEmit>1</tpEmit>' +
  '<finNFSe>0</finNFSe><cLocEmi>3550308</cLocEmi><prest><CNPJ>12345678000195</CNPJ><IM>12345</IM><regTrib><opSimpNac>3</opSimpNac>' +
  '<regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib></prest><toma><NIF>123456789</NIF><xNome>TEST CLIENT INC</xNome>' +
  '<end><endExt><cPais>US</cPais><cEndPost>10001</cEndPost><xCidade>New York</xCidade><xEstProvReg>NY</xEstProvReg></endExt>' +
  '<xLgr>Test Street</xLgr><nro>1</nro><xBairro>NI</xBairro></end></toma><indDest>0</indDest><serv><locPrest>' +
  '<cLocPrestacao>3550308</cLocPrestacao></locPrest><cServ><cTribNac>010101</cTribNac><cNBS>115022000</cNBS>' +
  '<xDescServ>Desenvolvimento de software sob encomenda &amp; "suporte" &lt;mensal&gt;.</xDescServ></cServ><comExt>' +
  '<mdPrestacao>1</mdPrestacao><vincPrest>0</vincPrest><tpMoeda>840</tpMoeda><mecAFComexP>01</mecAFComexP>' +
  '<mecAFComexT>01</mecAFComexT><movTempBens>1</movTempBens><mdic>0</mdic></comExt></serv><valores><vServPrest>' +
  '<vServ>5000.00</vServ></vServPrest><trib><tribMun><tribISSQN>3</tribISSQN><cPaisResult>US</cPaisResult>' +
  '<tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><pTotTribSN>2.00</pTotTribSN></totTrib></trib></valores><IBSCBS>' +
  '<valores><trib><CST>410</CST><cClassTrib>410004</cClassTrib></trib></valores></IBSCBS></infDPS>';

test('serializa na ordem do schema, igual ao XML montado à mão', () => {
  // As chaves fora de ordem não importam: a ordem vem do leiaute.
  const embaralhado = Object.fromEntries(Object.entries(dpsExportacao).reverse());
  assert.equal(serializarElemento(v102, 'infDPS', 'TCInfDPS', embaralhado), esperado);
});

test('acha o elemento assinado de cada raiz', () => {
  assert.deepEqual(elementoAssinado(v102, 'DPS'), { nome: 'infDPS', tipo: 'TCInfDPS' });
  assert.deepEqual(elementoAssinado(v102, 'pedRegEvento'), { nome: 'infPedReg', tipo: 'TCInfPedReg' });
});

test('junta todos os erros, com caminho e sugestão de nome', () => {
  const { prest, ...semPrest } = dpsExportacao;
  void prest;
  const errado = {
    ...semPrest,
    tpAmb: '3',
    serie: 'ABCDE',
    cnpj: '1',
    toma: { ...dpsExportacao.toma, CPF: '12345678909', end: { ...dpsExportacao.toma!.end!, xLgr: 'Rua — fora do Latin-1' } },
    // A descrição aceita qualquer caractere na v1.02 (o padrão inclui \s\S).
    serv: { ...dpsExportacao.serv, cServ: { ...dpsExportacao.serv.cServ, xDescServ: 'Travessão — aceito' } },
  };
  assert.throws(
    () => serializarElemento(v102, 'infDPS', 'TCInfDPS', errado),
    (err: unknown) => {
      assert.ok(err instanceof ErroValidacao);
      const por = Object.fromEntries(err.erros.map((e) => [`${e.caminho}|${e.regra}`, e.mensagem]));
      assert.match(por['infDPS.tpAmb|enumeracao']!, /"3" não é um valor permitido \(1, 2\)/);
      assert.ok(por['infDPS.serie|padrao']);
      assert.equal(por['infDPS.prest|obrigatorio'], 'campo obrigatório');
      assert.match(por['infDPS.cnpj|desconhecido']!, /não existe no leiaute 1\.02/);
      assert.match(por['infDPS.toma|escolha']!, /apenas um entre: CPF, NIF|apenas um entre: NIF, CPF/);
      assert.match(por['infDPS.toma.end.xLgr|padrao']!, /"—" está fora do Latin-1/);
      assert.equal(por['infDPS.serv.cServ.xDescServ|padrao'], undefined);
      return true;
    },
  );
});

test('sugere o nome certo para campo com caixa trocada', () => {
  const { erros } = analisarElemento(v102, 'infDPS', 'TCInfDPS', {
    ...dpsExportacao,
    prest: { cnpj: '12345678000195', regTrib: dpsExportacao.prest.regTrib },
  });
  const e = erros.find((x) => x.caminho === 'infDPS.prest.cnpj');
  assert.match(e!.mensagem, /você quis dizer "CNPJ"\?/);
});

test('no XSD, ^ e $ fora de classe são literais', () => {
  assert.ok(xsdRegex('a^b').test('a^b'));
  assert.ok(xsdRegex('[^0-9]+').test('abc'));
  assert.ok(!xsdRegex('[0-9]{2}').test('123'));
});

test('a v1.01 é um leiaute diferente (finNFSe fora da infDPS)', () => {
  const { erros } = analisarElemento(v101, 'infDPS', 'TCInfDPS', dpsExportacao);
  assert.ok(erros.some((e) => e.caminho === 'infDPS.finNFSe' && e.regra === 'desconhecido'));
});

// ---------- conformidade com o libxml2 ----------

let temXmllint = true;
try {
  execFileSync('xmllint', ['--version'], { stdio: 'ignore' });
} catch {
  temXmllint = false;
}

type Obj = Record<string, unknown>;

function folhas(o: Obj, prefixo: string[] = []): string[][] {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? folhas(v as Obj, [...prefixo, k]) : [[...prefixo, k]],
  );
}

function comValor(o: Obj, caminho: string[], valor: unknown): Obj {
  const [k, ...resto] = caminho;
  const copia: Obj = { ...o };
  if (resto.length === 0) {
    if (valor === undefined) delete copia[k!];
    else copia[k!] = valor;
  } else copia[k!] = comValor(o[k!] as Obj, resto, valor);
  return copia;
}

/** Cópia temporária dos XSDs com as mesmas correções de padrão do gerador. */
function xsdCorrigido(versao: string): string {
  const dir = mkdtempSync(join(tmpdir(), `nfse-lite-xsd-${versao}-`));
  cpSync(join(XSD, versao), dir, { recursive: true });
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const original = readFileSync(p, 'utf8');
    writeFileSync(p, original.replace(/(<xs:pattern value=")([^"]*)(")/g, (_m, a: string, v: string, b: string) => a + corrigirPadrao(v) + b));
  }
  return join(dir, `DPS_v${versao}.xsd`);
}

for (const [versao, schemaDef, exemplo] of [
  ['1.02', v102, dpsExportacao],
  ['1.01', v101, dpsExportacao101],
] as [string, SchemaDef, unknown][]) {
  test(`v${versao}: validador concorda com o xmllint em centenas de mutações`, { skip: !temXmllint && 'xmllint ausente' }, async () => {
    const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
    const cert = await carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
    const base = exemplo as Obj;

    const valores = [undefined, 'X'.repeat(2001), '0', '-1', 'A b', '1.234', '99999999999999999999', ' 1', 'ção—', '^1$'];
    const casos: { nome: string; obj: Obj }[] = [{ nome: 'original', obj: base }];
    for (const f of folhas(base)) {
      if (f[0] === 'Id') continue; // o Id entra na assinatura; testado à parte
      for (const v of valores) casos.push({ nome: `${f.join('.')}=${String(v).slice(0, 12)}`, obj: comValor(base, f, v) });
      const atual = f.reduce<unknown>((o, k) => (o as Obj)[k], base) as string;
      casos.push({ nome: `${f.join('.')}+sufixo`, obj: comValor(base, f, atual + atual) });
    }
    // Escolhas e grupos.
    casos.push({ nome: 'toma com NIF e CPF', obj: comValor(base, ['toma', 'CPF'], '12345678909') });
    casos.push({ nome: 'toma sem identificação', obj: comValor(base, ['toma', 'NIF'], undefined) });
    casos.push({ nome: 'sem serv', obj: comValor(base, ['serv'], undefined) });
    casos.push({ nome: 'tomador nacional', obj: comValor(comValor(base, ['toma', 'NIF'], undefined), ['toma', 'CNPJ'], '11222333000181') });

    const dir = mkdtempSync(join(tmpdir(), 'nfse-lite-conf-'));
    const arquivos = casos.map((c, i) => {
      const { xml, erros } = analisarElemento(schemaDef, 'infDPS', 'TCInfDPS', c.obj);
      const doc = assinarDocumento({ raiz: 'DPS', namespace: schemaDef.ns, atributos: { versao }, elemento: xml }, cert);
      const arquivo = join(dir, `${i}.xml`);
      writeFileSync(arquivo, doc);
      return { ...c, arquivo, nosso: erros.length === 0, erros };
    });

    let saida = '';
    try {
      saida = execFileSync('xmllint', ['--noout', '--schema', xsdCorrigido(versao), ...arquivos.map((a) => a.arquivo)], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      saida = String((err as { stderr?: string }).stderr ?? '');
    }
    const validos = new Set([...saida.matchAll(/^(\S+) validates$/gm)].map((m) => m[1]));
    const divergencias = arquivos
      .filter((a) => a.nosso !== validos.has(a.arquivo))
      .map((a) => `${a.nome}: nosso=${a.nosso ? 'válido' : 'inválido'} xmllint=${validos.has(a.arquivo) ? 'válido' : 'inválido'} ${a.erros.map((e) => e.mensagem).join('; ')}`);
    assert.equal(validos.has(arquivos[0]!.arquivo), true, 'o original precisa ser válido');
    assert.deepEqual(divergencias, [], `${divergencias.length} divergências em ${arquivos.length} casos`);
    assert.ok(arquivos.length > 300, `só ${arquivos.length} casos`);
  });
}
