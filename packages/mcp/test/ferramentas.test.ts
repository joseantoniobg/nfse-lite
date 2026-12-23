import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { carregarCertificado } from '../../core/src/cert/index.ts';
import { gerarDps, gerarPedidoEvento } from '../../core/src/dps/index.ts';
import { criarClienteSefin, type NfseEmitida } from '../../core/src/sefin/index.ts';
import { dpsExportacao } from '../../core/test/exemplos.ts';
import { iniciarSimulador, type Simulador } from '../../core/test/simulador-sefin.ts';
import { validar } from '../src/esquema.ts';
import { criarFerramentas, dataHora, idDpsDaNfse, mascarar, semAssinaturas, type Configuracao, type Ferramentas } from '../src/ferramentas.ts';
import type { ResultadoFerramenta } from '../src/protocolo.ts';

const fixtures = join(import.meta.dirname, '..', '..', 'core', 'test', 'fixtures', 'generated');
const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8')) as { senha: string };
const pfx = join(fixtures, 'moderno-aes256-sha256.pfx');

type Dados = Record<string, any>;

/** Chama a ferramenta como o servidor chama: argumentos conferidos contra o esquema antes. */
async function chamar(f: Ferramentas, nome: string, argumentos: Dados = {}): Promise<ResultadoFerramenta> {
  const ferramenta = f.lista.find((x) => x.name === nome);
  assert.ok(ferramenta, `ferramenta ${nome}`);
  assert.deepEqual(validar(ferramenta.inputSchema, argumentos), [], 'argumentos do teste fora do esquema');
  return ferramenta.executar(argumentos);
}
async function dados(f: Ferramentas, nome: string, argumentos: Dados = {}): Promise<Dados> {
  const r = await chamar(f, nome, argumentos);
  assert.ok(!r.erro, r.texto);
  return r.estruturado!;
}
async function erro(f: Ferramentas, nome: string, argumentos: Dados = {}): Promise<string> {
  const r = await chamar(f, nome, argumentos);
  assert.equal(r.erro, true, JSON.stringify(r.estruturado));
  return r.texto!;
}

const local = criarFerramentas({ ambiente: 'producao' });

// ---------- a lista ----------

test('nove ferramentas, todas só de leitura, com esquema fechado e descrição', () => {
  assert.deepEqual(
    local.lista.map((f) => f.name),
    ['situacao', 'explicar_erro', 'exige_ibscbs', 'montar_dps', 'consultar_nfse', 'consultar_dps', 'listar_eventos_nfse', 'listar_documentos', 'parametros_municipais'],
  );
  for (const f of local.lista) {
    assert.match(f.name, /^[a-z_]{1,64}$/);
    assert.ok(f.description.length > 80 && f.title.length > 3, f.name);
    assert.equal(f.inputSchema.type, 'object');
    assert.equal(f.inputSchema.additionalProperties, false, f.name);
    assert.deepEqual({ ...f.annotations, openWorldHint: undefined }, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: undefined }, f.name);
  }
  assert.deepEqual(
    local.lista.filter((f) => f.annotations.openWorldHint).map((f) => f.name),
    ['consultar_nfse', 'consultar_dps', 'listar_eventos_nfse', 'listar_documentos', 'parametros_municipais'],
  );
  // Nenhuma ferramenta recebe caminho de arquivo nem endereço: isso só vem da configuração.
  assert.ok(!/arquivo|caminho|url|senha/i.test(JSON.stringify(local.lista.map((f) => Object.keys(f.inputSchema.properties ?? {})))));
});

// ---------- ferramentas locais ----------

test('situacao sem certificado', async () => {
  const s = await dados(local, 'situacao');
  assert.equal(s.ambiente, 'producao');
  assert.equal(s.somenteLeitura, true);
  assert.equal(s.certificado, null);
  assert.equal(s.consultasDisponiveis, false);
  assert.ok(s.regraIbsCbs.versao >= 2 && s.regraIbsCbs.link.startsWith('https://'));
  assert.ok(s.codigosNoCatalogoDeErros > 600);
});

test('explicar_erro: catálogo oficial, código desconhecido e contexto', async () => {
  const r = await dados(local, 'explicar_erro', { codigos: ['e0014', 'E9999', 'E2220'] });
  assert.deepEqual(r.erros.map((e: Dados) => [e.codigo, e.conhecido]), [['E0014', true], ['E9999', false], ['E2220', true]]);
  assert.ok(r.erros[0].mensagem.length > 10);
  assert.equal(r.erros[0].documento, 'dps');
  assert.ok(Array.isArray(r.erros[0].campos));
  assert.equal(r.erros[2].documento, 'distribuicao');
  const noEvento = await dados(local, 'explicar_erro', { codigos: ['E0840'], documento: 'evento', versao: '1.02' });
  assert.equal(noEvento.erros[0].documento, 'evento');
});

test('exige_ibscbs: decisão, hipótese e norma com link', async () => {
  const locacao = await dados(local, 'exige_ibscbs', { competencia: '2027-01-15', cTribNac: '99.03.01', opSimpNac: '1' });
  assert.equal(locacao.exigido, true);
  assert.equal(locacao.recusaSemGrupo, true);
  assert.equal(locacao.desde, '2027-01-01');
  assert.equal(locacao.hipotese.id, 'locacao');
  assert.match(locacao.norma.norma, /Ato Conjunto RFB\/CGIBS nº 7\/2026/);
  assert.ok(locacao.norma.link.startsWith('https://www.cgibs.gov.br/'));
  assert.ok(!('hipoteses' in locacao.norma), 'a regra inteira não vai na resposta');
  const simples = await dados(local, 'exige_ibscbs', { competencia: '2026-12-22', cTribNac: '010101', opSimpNac: '3' });
  assert.equal(simples.exigido, false);
  assert.equal(simples.recusaSemGrupo, false);
  const antes = await dados(local, 'exige_ibscbs', { competencia: '2026-12-01', cTribNac: '010501', opSimpNac: '1', legislacaoEm: '2026-11-12' });
  assert.equal(antes.norma.versaoDaRegra, 1);
});

test('exige_ibscbs: entrada que o esquema aceita mas a regra recusa vira erro legível', async () => {
  assert.match(await erro(local, 'exige_ibscbs', { competencia: '2027-13-45', cTribNac: '010101', opSimpNac: '1' }), /competencia/);
  assert.match(await erro(local, 'exige_ibscbs', { competencia: '2027-01-01', cTribNac: '500101', opSimpNac: '1' }), /cTribNac/);
});

const nota = {
  ambiente: 'producaoRestrita',
  prestador: { cnpj: '12.345.678/0001-95', im: '12345', municipio: '3550308', opSimpNac: '3' },
  tomador: { cnpj: '11.222.333/0001-81', nome: 'Cliente Ltda', endereco: { municipio: '3550308', cep: '01001-000', logradouro: 'Praça da Sé', numero: '1', bairro: 'Sé' } },
  serie: 900,
  numero: '7',
  servico: { cTribNac: '01.01.01', cNBS: '1.1502.20.00', descricao: 'Desenvolvimento de software sob encomenda.' },
  valores: { servico: '1500.00' },
  ibscbs: { cst: '000', cClassTrib: '000001', cIndOp: '100301' },
  emissao: '2026-12-21T18:00:00-03:00',
};

test('montar_dps: nota válida devolve a infDPS montada, sem assinar', async () => {
  const r = await dados(local, 'montar_dps', nota);
  assert.equal(r.valida, true);
  assert.deepEqual(r.erros, []);
  assert.equal(r.infDPS.Id, 'DPS355030821234567800019500900000000000000007');
  assert.equal(r.infDPS.dhEmi, '2026-12-21T18:00:00-03:00');
  assert.equal(r.infDPS.valores.vServPrest.vServ, '1500.00');
  assert.equal(r.infDPS.toma.CNPJ, '11222333000181');
  assert.ok(!JSON.stringify(r).includes('Signature'));
});

test('montar_dps: regras da SEFIN e erros de leiaute saem juntos, com o campo', async () => {
  // Regime normal em 2027 sem o grupo IBS/CBS, e tomador igual ao prestador.
  const { ibscbs: _i, ...semGrupo } = nota;
  const regras = await dados(local, 'montar_dps', { ...semGrupo, prestador: { ...nota.prestador, opSimpNac: '1' }, tomador: { cnpj: '12345678000195' }, competencia: '2026-12-21' });
  assert.equal(regras.valida, false);
  assert.equal(regras.infDPS, undefined);
  assert.deepEqual(regras.erros.map((e: Dados) => e.campo).sort(), ['infDPS.IBSCBS', 'infDPS.toma']);
  assert.match(regras.erros.find((e: Dados) => e.campo === 'infDPS.IBSCBS').mensagem, /E0855|IBS\/CBS/);
  // Leiaute: CEP com letra e e-mail fora do padrão passam pelo montador e caem no XSD.
  const leiauteRuim = await dados(local, 'montar_dps', { ...nota, tomador: { ...nota.tomador, endereco: { ...nota.tomador.endereco, cep: 'ABCDE-000' } } });
  assert.equal(leiauteRuim.valida, false);
  assert.ok(leiauteRuim.erros.some((e: Dados) => e.campo === 'infDPS.toma.end.endNac.CEP'), JSON.stringify(leiauteRuim.erros));
});

test('montar_dps: mais de um identificador (ou nenhum) no tomador e no intermediário é erro, não escolha', async () => {
  const dois = await dados(local, 'montar_dps', { ...nota, tomador: { ...nota.tomador, cpf: '529.982.247-25' } });
  assert.equal(dois.valida, false);
  assert.equal(dois.infDPS, undefined);
  assert.deepEqual(dois.erros.filter((e: Dados) => e.campo === 'infDPS.toma').map((e: Dados) => [e.regra, e.mensagem]), [
    ['escolha', 'informe exatamente um entre cnpj, cpf, nif e semNif no tomador (vieram cnpj, cpf)'],
  ]);
  const nenhum = await dados(local, 'montar_dps', { ...nota, intermediario: { nome: 'Sem documento' } });
  assert.ok(nenhum.erros.some((e: Dados) => e.campo === 'infDPS.interm' && /não veio nenhum/.test(e.mensagem)), JSON.stringify(nenhum.erros));
  // O prestador já é conferido pelo montador.
  const prestador = await dados(local, 'montar_dps', { ...nota, prestador: { ...nota.prestador, cpf: '529.982.247-25' } });
  assert.ok(prestador.erros.some((e: Dados) => e.campo === 'infDPS.prest'), JSON.stringify(prestador.erros));
});

test('montar_dps: a emissão exige data, hora e fuso', () => {
  const esquema = local.lista.find((x) => x.name === 'montar_dps')!.inputSchema;
  for (const emissao of ['2026-12-21T18:00:00-03:00', '2026-12-21T21:00:00Z', '2026-12-21T18:00-03:00', '2026-12-21T21:00:00.123Z']) {
    assert.deepEqual(validar(esquema, { ...nota, emissao }), [], emissao);
  }
  // Sem fuso, o dia da nota dependeria do relógio de quem roda o servidor.
  for (const emissao of ['2026-12-21', '2026-12-21T18:00:00', '2026-12-21 18:00:00-03:00', 'ontem', '21/12/2026']) {
    assert.equal(validar(esquema, { ...nota, emissao }).length, 1, emissao);
  }
});

test('montar_dps: dia ou hora que não existe é recusado, não trocado por outra data', async () => {
  assert.equal(dataHora('2026-12-21T18:00:00-03:00')?.toISOString(), '2026-12-21T21:00:00.000Z');
  assert.equal(dataHora('2028-02-29T23:59:59Z')?.toISOString(), '2028-02-29T23:59:59.000Z');
  assert.equal(dataHora('2026-12-21T18:00+05:30')?.toISOString(), '2026-12-21T12:30:00.000Z');
  // O Date sozinho aceitaria 30 de fevereiro e devolveria 2 de março.
  for (const texto of ['2026-02-30T12:00:00-03:00', '2027-02-29T12:00:00Z', '2026-04-31T00:00:00Z', '2026-12-21T24:00:00Z', '2026-12-21T12:60:00Z', '2026-00-10T12:00:00Z', '2026-12-21T12:00:00+99:00']) {
    assert.equal(dataHora(texto), undefined, texto);
    assert.match(await erro(local, 'montar_dps', { ...nota, emissao: texto }), /data ou hora inexistente/, texto);
  }
});

test('montar_dps: data inválida e grupo livre mal formado não derrubam o servidor', async () => {
  assert.match(await erro(local, 'montar_dps', { ...nota, emissao: '2026-13-45T99:00:00-03:00' }), /ISO 8601/);
  for (const ibscbs of [{ valores: 'x' }, { valores: null }, { cst: '000' }, {}]) {
    const r = await chamar(local, 'montar_dps', { ...nota, ibscbs });
    assert.ok(r.erro === true || r.estruturado!.valida === false, JSON.stringify(ibscbs));
  }
  for (const grupo of ['comExt', 'infoCompl']) {
    const r = await chamar(local, 'montar_dps', { ...nota, servico: { ...nota.servico, [grupo]: { inventado: [1, { a: null }] } } });
    assert.ok(r.erro === true || r.estruturado!.valida === false, grupo);
  }
  const r = await chamar(local, 'montar_dps', { ...nota, valores: { servico: '10', tributosFederais: { x: 1 }, totalTributos: { y: [] } } });
  assert.ok(r.erro === true || r.estruturado!.valida === false);
});

test('sem certificado, as consultas explicam como configurar e não gastam o limite', async () => {
  const f = criarFerramentas({ ambiente: 'producao', requisicoesPorMinuto: 1 });
  for (let i = 0; i < 3; i++) {
    const texto = await erro(f, 'consultar_dps', { idDps: '3'.repeat(42) });
    assert.match(texto, /NFSE_CERT_ARQUIVO/);
    assert.match(texto, /explicar_erro/);
  }
});

test('certificado que não abre: erro legível, sem a senha, e nova tentativa depois', async () => {
  const errada = criarFerramentas({ ambiente: 'producao', certificado: { arquivo: pfx, senha: 'senha-errada-123' } });
  const texto = await erro(errada, 'consultar_dps', { idDps: '3'.repeat(42) });
  assert.match(texto, /senha_incorreta/);
  assert.ok(!texto.includes('senha-errada-123'));
  const s = await dados(errada, 'situacao');
  assert.match(s.certificado.problema, /senha_incorreta/);
  assert.equal(s.consultasDisponiveis, false);
  const ausente = criarFerramentas({ ambiente: 'producao', certificado: { arquivo: join(fixtures, 'nao-existe.pfx'), senha } });
  const semArquivo = await erro(ausente, 'consultar_dps', { idDps: '3'.repeat(42) });
  assert.match(semArquivo, /ENOENT/);
  assert.ok(!semArquivo.includes(fixtures), 'o caminho do arquivo não vai na mensagem');
});

test('mascarar esconde o meio do CNPJ e as pontas do CPF', () => {
  assert.equal(mascarar('12345678000195'), '12.345.***/****-95');
  assert.equal(mascarar('52998224725'), '***.982.247-**');
});

test('idDpsDaNfse lê o Id da única infDPS', () => {
  const id = `DPS${'3'.repeat(42)}`;
  assert.equal(idDpsDaNfse(`<NFSe><infNFSe Id="NFS1"><DPS versao="1.02"><infDPS Id="${id}"><x/></infDPS></DPS></infNFSe></NFSe>`), id);
  assert.equal(idDpsDaNfse(`<NFSe><infDPS Id="${id}"/><infDPS Id="${id}"/></NFSe>`), undefined);
  assert.equal(idDpsDaNfse('<NFSe><infDPS Id="DPS12"/></NFSe>'), undefined);
  assert.equal(idDpsDaNfse('<NFSe><infDPSx Id="x"/></NFSe>'), undefined);
});

test('semAssinaturas tira só os blocos Signature', () => {
  const xml = '<NFSe><infNFSe Id="NFS1"><DPS><infDPS Id="DPS1"><x>1</x></infDPS><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo/></Signature></DPS></infNFSe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><a>\n</a></Signature></NFSe>';
  assert.equal(semAssinaturas(xml), '<NFSe><infNFSe Id="NFS1"><DPS><infDPS Id="DPS1"><x>1</x></infDPS></DPS></infNFSe></NFSe>');
  assert.equal(semAssinaturas('<a><SignatureValue>x</SignatureValue></a>'), '<a><SignatureValue>x</SignatureValue></a>');
});

// ---------- consultas, contra o simulador da SEFIN e do ADN ----------

let sim: Simulador;
let cfg: Configuracao;
let f: Ferramentas;
const notas: NfseEmitida[] = [];

before(async () => {
  sim = await iniciarSimulador();
  cfg = { ambiente: 'producaoRestrita', certificado: { arquivo: pfx, senha }, simulador: { url: sim.url, ca: sim.ca }, timeoutMs: 2000 };
  f = criarFerramentas(cfg);
  // Três notas e o cancelamento da segunda, emitidos pelo SDK (o servidor MCP não emite).
  const certificado = await carregarCertificado({ arquivo: pfx, senha });
  const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] } });
  for (let n = 1; n <= 3; n++) {
    const Id = dpsExportacao.Id.slice(0, -15) + String(n).padStart(15, '0');
    notas.push(await sefin.emitir(await gerarDps('1.02', { ...dpsExportacao, Id, nDPS: String(n) }, { certificado })));
  }
  const chave = notas[1]!.chaveAcesso;
  const pedido = await gerarPedidoEvento(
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
    { certificado },
  );
  await sefin.registrarEvento(chave, pedido);
  sefin.fechar();
  sim.chamadas.length = 0;
});
after(async () => {
  f.fechar();
  await sim.fechar();
});

test('situacao com certificado: titular e validade', async () => {
  const s = await dados(f, 'situacao');
  assert.equal(s.ambiente, 'simulador');
  assert.equal(s.certificado.titular, 'CNPJ');
  assert.equal(s.certificado.cnpj, '12.345.***/****-95');
  assert.ok(!JSON.stringify(s).includes('12345678000195'), 'o número inteiro do titular não sai pela situacao');
  assert.match(s.certificado.validoAte, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(s.certificado.diasParaVencer > 0);
  assert.equal(s.consultasDisponiveis, true);
  assert.deepEqual(sim.chamadas, [], 'situacao não usa a rede');
});

test('consultar_nfse: nota ativa, com o XML sem os blocos de assinatura', async () => {
  const chave = notas[0]!.chaveAcesso;
  const r = await dados(f, 'consultar_nfse', { chave });
  assert.equal(r.ambiente, 'simulador');
  assert.equal(r.encontrada, true);
  assert.equal(r.chaveAcesso, chave);
  assert.equal(r.assinaturaDaSefinConferida, true);
  assert.equal(r.cancelada, false);
  assert.deepEqual(r.cancelamentos, []);
  assert.ok(r.xml.includes(`Id="NFS${chave}"`) && r.xml.includes('<xDescServ>'));
  assert.ok(!r.xml.includes('<Signature') && !r.xml.includes('X509Certificate'));
  assert.ok(r.xml.length < notas[0]!.nfseXml.length / 1.5);
  const completo = await dados(f, 'consultar_nfse', { chave, xmlCompleto: true });
  assert.equal(completo.xml, notas[0]!.nfseXml);
});

test('consultar_nfse: nota cancelada traz o evento; chave inexistente não é erro', async () => {
  const r = await dados(f, 'consultar_nfse', { chave: notas[1]!.chaveAcesso });
  assert.equal(r.cancelada, true);
  assert.equal(r.cancelamentos.length, 1);
  assert.equal(r.cancelamentos[0].tipoEvento, '101101');
  assert.equal(r.cancelamentos[0].descricao, 'Cancelamento de NFS-e');
  assert.ok(r.cancelamentos[0].xml.includes('<e101101>') && !r.cancelamentos[0].xml.includes('<Signature'));
  const inexistente = notas[0]!.chaveAcesso.slice(0, 23) + '9'.repeat(13) + notas[0]!.chaveAcesso.slice(36);
  assert.deepEqual(await dados(f, 'consultar_nfse', { chave: inexistente }), { ambiente: 'simulador', encontrada: false, chaveAcesso: inexistente });
});

test('consultar_nfse: se a consulta dos eventos falha, a nota vem com a situação não confirmada', async () => {
  const chave = notas[0]!.chaveAcesso;
  // As consultas não repetem sozinhas: uma falha por rota basta.
  for (const tipo of ['101101', '105102', '105104', '305101']) sim.falhar(`GET /nfse/${chave}/eventos/${tipo}/1`, '503');
  const r = await dados(f, 'consultar_nfse', { chave });
  assert.equal(r.encontrada, true);
  assert.equal(r.cancelada, null);
  assert.match(r.aviso, /não está confirmada/);
  // Passada a falha, a situação volta a ser conhecida.
  assert.equal((await dados(f, 'consultar_nfse', { chave })).cancelada, false);
});

test('consultar_dps: com e sem o prefixo, vínculo conferido na NFS-e, e DPS que não virou nota', async () => {
  const id = dpsExportacao.Id.slice(0, -15) + '000000000000001';
  const antes = sim.chamadas.length;
  const r = await dados(f, 'consultar_dps', { idDps: id });
  assert.equal(r.existeNfse, true);
  assert.equal(r.chaveAcesso, notas[0]!.chaveAcesso);
  assert.equal(r.vinculoConferido, true);
  assert.deepEqual(sim.chamadas.slice(antes), [`GET /dps/${id.slice(3)}`, `GET /nfse/${notas[0]!.chaveAcesso}`]);
  assert.equal((await dados(f, 'consultar_dps', { idDps: id.slice(3) })).chaveAcesso, notas[0]!.chaveAcesso);
  const nao = await dados(f, 'consultar_dps', { idDps: id.slice(3, -3) + '999' });
  assert.equal(nao.existeNfse, false);
});

test('consultar_dps: sem conseguir a NFS-e, devolve a chave como não conferida', async () => {
  const id = dpsExportacao.Id.slice(0, -15) + '000000000000001';
  sim.falhar(`GET /nfse/${notas[0]!.chaveAcesso}`, '503');
  const r = await dados(f, 'consultar_dps', { idDps: id });
  assert.equal(r.chaveAcesso, notas[0]!.chaveAcesso);
  assert.equal(r.vinculoConferido, false);
  assert.match(r.aviso, /consultar_nfse/);
});

/** POST /nfse direto, sem o SDK (que recusaria a resposta adulterada): devolve o XML que o simulador assinou. */
function emitirCru(dpsXml: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const corpo = JSON.stringify({ dpsXmlGZipB64: gzipSync(dpsXml).toString('base64') });
    const req = request(`${sim.url}/nfse`, { method: 'POST', pfx: readFileSync(pfx), passphrase: senha, ca: sim.ca, headers: { 'content-type': 'application/json' } }, (res) => {
      const partes: Buffer[] = [];
      res.on('data', (d: Buffer) => partes.push(d));
      res.on('end', () => {
        try {
          const json = JSON.parse(Buffer.concat(partes).toString()) as { nfseXmlGZipB64: string };
          resolve(gunzipSync(Buffer.from(json.nfseXmlGZipB64, 'base64')).toString());
        } catch (e) {
          reject(e as Error);
        }
      });
    });
    req.on('error', reject);
    req.end(corpo);
  });
}

test('consultar_dps: se a NFS-e indicada veio de outra DPS, a chave não é devolvida', async () => {
  // Uma "SEFIN" que erra: a nota guardada para a DPS 4 traz, assinada, a infDPS de outro Id.
  const certificado = await carregarCertificado({ arquivo: pfx, senha });
  const id = dpsExportacao.Id.slice(0, -15) + '000000000000004';
  const outro = dpsExportacao.Id.slice(0, -15) + '000000000000099';
  let chave = '';
  sim.adulterar = (resposta) => {
    chave = resposta.chaveAcesso;
    return { chaveAcesso: resposta.chaveAcesso, xml: resposta.xml.replace(`Id="${id}"`, `Id="${outro}"`) };
  };
  try {
    const dpsXml = await gerarDps('1.02', { ...dpsExportacao, Id: id, nDPS: '4' }, { certificado });
    const adulterada = await emitirCru(dpsXml);
    // Este POST é do teste, não do servidor MCP: sai do registro que o último teste confere.
    assert.equal(sim.chamadas.pop(), 'POST /nfse');
    assert.equal(idDpsDaNfse(adulterada), outro);
    sim.notas.set(chave, { ...sim.notas.get(chave)!, xml: adulterada });
  } finally {
    sim.adulterar = undefined;
  }
  const texto = await erro(f, 'consultar_dps', { idDps: id });
  assert.match(texto, /outra DPS/);
  assert.ok(!texto.includes(chave));
  sim.notas.delete(chave);
  sim.distribuidos.pop();
});

test('listar_eventos_nfse: a nota e o cancelamento, com XML só quando pedido', async () => {
  const chave = notas[1]!.chaveAcesso;
  const r = await dados(f, 'listar_eventos_nfse', { chave });
  assert.equal(r.total, 2);
  assert.deepEqual(r.documentos.map((d: Dados) => [d.tipo, d.tipoEvento]), [['NFSE', undefined], ['EVENTO', 'CANCELAMENTO']]);
  assert.ok(r.documentos.every((d: Dados) => d.xml === undefined && d.chaveAcesso === chave));
  const comXml = await dados(f, 'listar_eventos_nfse', { chave, incluirXml: true });
  assert.ok(comXml.documentos[1].xml.includes('<e101101>') && !comXml.documentos[1].xml.includes('<Signature'));
});

test('listar_documentos: por NSU, com limite e continuação, e por dia', async () => {
  const tudo = await dados(f, 'listar_documentos', { desdeNsu: 0 });
  assert.deepEqual(tudo.documentos.map((d: Dados) => [d.nsu, d.tipo]), [[1, 'NFSE'], [2, 'NFSE'], [3, 'NFSE'], [4, 'EVENTO']]);
  assert.equal(tudo.ultimoNsu, 4);
  assert.ok(tudo.documentos.every((d: Dados) => d.xml === undefined));
  const pagina = await dados(f, 'listar_documentos', { desdeNsu: 0, limite: 2 });
  assert.deepEqual(pagina.documentos.map((d: Dados) => d.nsu), [1, 2]);
  assert.equal(pagina.ultimoNsu, 2);
  assert.equal(pagina.fim, false);
  const resto = await dados(f, 'listar_documentos', { desdeNsu: pagina.ultimoNsu });
  assert.deepEqual(resto.documentos.map((d: Dados) => d.nsu), [3, 4]);
  const fim = await dados(f, 'listar_documentos', { desdeNsu: 4 });
  assert.deepEqual([fim.documentos, fim.fim], [[], true]);
  const comXml = await dados(f, 'listar_documentos', { desdeNsu: 0, incluirXml: true, limite: 50 });
  assert.equal(comXml.documentos.length, 4);
  assert.ok(comXml.documentos[0].xml.includes('<infNFSe') && !comXml.documentos[0].xml.includes('<Signature'));
  const hojeBrasilia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const dia = await dados(f, 'listar_documentos', { desdeDia: tudo.documentos[0].geradoEm?.slice(0, 10) ?? hojeBrasilia });
  assert.equal(dia.documentos[0].nsu, 1);
  const vazio = await dados(f, 'listar_documentos', { desdeDia: '2020-01-01' });
  assert.deepEqual([vazio.documentos, vazio.fim], [[], true]);
  assert.match(vazio.aviso, /2020-01-01/);
  assert.match(await erro(f, 'listar_documentos', {}), /desdeNsu ou desdeDia/);
  assert.match(await erro(f, 'listar_documentos', { desdeNsu: 0, desdeDia: '2026-12-21' }), /um dos dois/);
});

test('listar_documentos: com XML, no máximo 5 documentos por chamada', async () => {
  const original = [...sim.distribuidos];
  try {
    while (sim.distribuidos.length < 8) sim.distribuidos.push({ ...original[0]!, NSU: sim.distribuidos.length + 1 });
    const r = await dados(f, 'listar_documentos', { desdeNsu: 0, incluirXml: true, limite: 50 });
    assert.equal(r.documentos.length, 5);
    assert.equal(r.ultimoNsu, 5);
    assert.equal(r.fim, false);
  } finally {
    sim.distribuidos.length = 0;
    sim.distribuidos.push(...original);
  }
});

test('parametros_municipais: cada consulta, o que falta e o filtro de serviços', async () => {
  const convenio = await dados(f, 'parametros_municipais', { consulta: 'convenio', municipio: '3550308' });
  assert.equal(convenio.consulta, 'convenio');
  assert.ok('resultado' in convenio);
  const aliquota = await dados(f, 'parametros_municipais', { consulta: 'aliquota', municipio: '3550308', servico: '010101', competencia: '2026-12-21' });
  assert.ok(Array.isArray(aliquota.resultado));
  assert.equal(aliquota.competencia, '2026-12-21');
  assert.ok(sim.chamadas.some((c) => c.includes('/parametrizacao/3550308/01.01.01.000/2026-12-21/aliquota')), sim.chamadas.join(' | '));
  assert.match(await erro(f, 'parametros_municipais', { consulta: 'aliquota', municipio: '3550308' }), /precisa de servico/);
  assert.match(await erro(f, 'parametros_municipais', { consulta: 'beneficio', municipio: '3550308' }), /precisa de numeroBeneficio/);
  const servicos = await dados(f, 'parametros_municipais', { consulta: 'servicos', municipio: '3550308' });
  assert.match(servicos.competencia, /^\d{4}-\d{2}-\d{2}$/, 'sem competência, usa hoje');
  assert.ok(servicos.total >= 1 && servicos.resultado.length <= 50);
  const nenhum = await dados(f, 'parametros_municipais', { consulta: 'servicos', municipio: '3550308', filtro: 'zzz-inexistente' });
  assert.deepEqual([nenhum.total, nenhum.resultado], [0, []]);
  for (const consulta of ['historico_aliquotas', 'regimes_especiais']) {
    assert.ok('resultado' in (await dados(f, 'parametros_municipais', { consulta, municipio: '3550308', servico: '01.01.01' })), consulta);
  }
  assert.ok('resultado' in (await dados(f, 'parametros_municipais', { consulta: 'retencoes', municipio: '3550308' })));
  assert.ok('resultado' in (await dados(f, 'parametros_municipais', { consulta: 'beneficio', municipio: '3550308', numeroBeneficio: '12345678901' })));
});

test('rejeição da SEFIN vira erro com a explicação do catálogo, sem o corpo bruto', async () => {
  // Chave de outro contribuinte: o ADN recusa com E2241.
  const alheia = `${notas[0]!.chaveAcesso.slice(0, 10)}99999999000191${notas[0]!.chaveAcesso.slice(24)}`;
  const texto = await erro(f, 'listar_eventos_nfse', { chave: alheia });
  assert.match(texto, /E2241/);
  assert.match(texto, /No catálogo oficial:\n- E2241: /);
});

test('assinatura da SEFIN que não confere: o documento não é devolvido', async () => {
  // Um intermediário troca um dígito do valor depois de a SEFIN assinar.
  sim.interceptar = (xml) => xml.replace('<vServ>', '<vServ>9');
  try {
    const r = await chamar(f, 'consultar_nfse', { chave: notas[2]!.chaveAcesso });
    assert.equal(r.erro, true);
    assert.match(r.texto!, /assinatura/i);
    assert.match(r.texto!, /não foi devolvido/);
    assert.ok(!r.texto!.includes('<vServ>'));
    assert.equal(r.estruturado, undefined);
  } finally {
    sim.interceptar = undefined;
  }
});

test('falha de comunicação vira erro legível', async () => {
  const fora = criarFerramentas({ ...cfg, simulador: { url: 'https://127.0.0.1:9', ca: sim.ca }, timeoutMs: 300 });
  try {
    assert.match(await erro(fora, 'consultar_dps', { idDps: '3'.repeat(42) }), /Sem resposta utilizável/);
  } finally {
    fora.fechar();
  }
});

test('limite de requisições por minuto, contando as que cada ferramenta faz', async () => {
  const curto = criarFerramentas({ ...cfg, requisicoesPorMinuto: 6 });
  try {
    const id = dpsExportacao.Id.slice(0, -15) + '000000000000001';
    const antes = sim.chamadas.length;
    await dados(curto, 'consultar_nfse', { chave: notas[0]!.chaveAcesso }); // a nota e os 4 eventos de cancelamento
    assert.equal(sim.chamadas.length - antes, 5);
    await dados(curto, 'parametros_municipais', { consulta: 'convenio', municipio: '3550308' });
    assert.match(await erro(curto, 'consultar_dps', { idDps: id }), /Limite de 6 requisições por minuto.*Aguarde \d+ s/);
    assert.equal(sim.chamadas.length - antes, 6, 'a chamada recusada não chega à SEFIN');
    // As ferramentas locais não contam.
    await dados(curto, 'explicar_erro', { codigos: ['E0014'] });
    assert.equal((await dados(curto, 'situacao')).requisicoesPorMinuto, 6);
  } finally {
    curto.fechar();
  }
});

test('certificado que não abre também gasta o limite: nada de tentar a senha em laço', async () => {
  const errada = criarFerramentas({ ...cfg, certificado: { arquivo: pfx, senha: 'senha-errada-123' }, requisicoesPorMinuto: 4 });
  assert.match(await erro(errada, 'consultar_dps', { idDps: '3'.repeat(42) }), /senha_incorreta/);
  assert.match(await erro(errada, 'consultar_dps', { idDps: '3'.repeat(42) }), /senha_incorreta/);
  assert.match(await erro(errada, 'consultar_dps', { idDps: '3'.repeat(42) }), /Limite de 4 requisições/);
});

test('as consultas só fazem GET e HEAD: nada é escrito na SEFIN nem no ADN', () => {
  assert.ok(sim.chamadas.length > 20);
  assert.deepEqual([...new Set(sim.chamadas.map((c) => c.split(' ')[0]))].sort(), ['GET']);
});
