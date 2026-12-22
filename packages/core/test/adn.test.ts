import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { carregarCertificado, type CertificadoA1 } from '../src/cert/index.ts';
import { gerarDps, gerarPedidoEvento } from '../src/dps/index.ts';
import { codigoServico, criarClienteAdn, ENDERECOS_ADN, type ClienteAdn } from '../src/adn/index.ts';
import { explicarErros } from '../src/erros/index.ts';
import { compactar, criarClienteSefin, ErroComunicacao, ErroSefin, type ClienteSefin, type NfseEmitida } from '../src/sefin/index.ts';
import { dpsExportacao } from './exemplos.ts';
import { iniciarSimulador, type Simulador } from './simulador-sefin.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
let cert: CertificadoA1;
let sim: Simulador;
let sefin: ClienteSefin;
let adn: ClienteAdn;
const notas: NfseEmitida[] = [];

before(async () => {
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  cert = await carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
  sim = await iniciarSimulador();
  sefin = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, timeoutMs: 500, espera: () => 10 });
  adn = criarClienteAdn({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, timeoutMs: 500, espera: () => 10 });
  // Três notas e o cancelamento da segunda: NSU 1, 2, 3 (NFS-e) e 4 (evento).
  for (let n = 1; n <= 3; n++) {
    const Id = dpsExportacao.Id.slice(0, -15) + String(n).padStart(15, '0');
    notas.push(await sefin.emitir(await gerarDps('1.02', { ...dpsExportacao, Id, nDPS: String(n) }, { certificado: cert })));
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
    { certificado: cert },
  );
  await sefin.registrarEvento(chave, pedido);
});
after(async () => {
  sefin.fechar();
  adn.fechar();
  await sim.fechar();
});
beforeEach(() => {
  sim.chamadas.length = 0;
  sim.loteAdn = 50;
  sim.loteForcado = undefined;
});

test('endereços oficiais do ADN', () => {
  assert.equal(ENDERECOS_ADN.producao, 'https://adn.nfse.gov.br');
  assert.equal(ENDERECOS_ADN.producaoRestrita, 'https://adn.producaorestrita.nfse.gov.br');
});

test('distribui por NSU com o CNPJ do certificado e descompacta os XMLs', async () => {
  const lote = await adn.distribuir(0);
  assert.deepEqual(
    lote.documentos.map((d) => [d.nsu, d.tipo, d.tipoEvento]),
    [[1, 'NFSE', undefined], [2, 'NFSE', undefined], [3, 'NFSE', undefined], [4, 'EVENTO', 'CANCELAMENTO']],
  );
  assert.equal(lote.documentos[0]!.xml, notas[0]!.nfseXml);
  assert.equal(lote.documentos[3]!.chaveAcesso, notas[1]!.chaveAcesso);
  assert.match(lote.documentos[3]!.xml, /^<evento /);
  assert.equal(lote.ultimoNsu, 4);
  assert.equal(lote.fim, false);
  assert.equal(lote.tipoConsulta, 'CnpjBase');
  // O ADN real rejeita sem cnpjConsulta: o cliente manda o do certificado.
  assert.deepEqual(sim.chamadas, ['GET /contribuintes/DFe/0']);
});

test('fim da fila: 404 E2220 vira lote vazio, não erro', async () => {
  const lote = await adn.distribuir(4);
  assert.deepEqual(lote.documentos, []);
  assert.equal(lote.fim, true);
  assert.equal(lote.ultimoNsu, 4);
});

test('lote=false traz um documento só', async () => {
  const lote = await adn.distribuir(1, { lote: false });
  assert.deepEqual(lote.documentos.map((d) => d.nsu), [2]);
});

test('o iterador percorre lote a lote até o fim', async () => {
  sim.loteAdn = 3;
  const nsus: number[] = [];
  for await (const d of adn.documentos(0)) nsus.push(d.nsu);
  assert.deepEqual(nsus, [1, 2, 3, 4]);
  assert.deepEqual(sim.chamadas, ['GET /contribuintes/DFe/0', 'GET /contribuintes/DFe/3', 'GET /contribuintes/DFe/4']);
});

test('o iterador para se o ADN devolver NSU que não avança', async () => {
  // Lote com NSU menor ou igual ao pedido: o cliente não pode girar em falso.
  sim.loteForcado = [{ ...sim.distribuidos[0]!, NSU: 2 }];
  const nsus: number[] = [];
  for await (const d of adn.documentos(2)) nsus.push(d.nsu);
  assert.deepEqual(nsus, [2]);
  assert.deepEqual(sim.chamadas, ['GET /contribuintes/DFe/2']);
});

test('filtro de inscrição: cnpj de outra inscrição, cnpj e cpf juntos, formato', async () => {
  assert.deepEqual((await adn.distribuir(0, { cnpj: '11222333000181' })).documentos, []);
  await assert.rejects(adn.distribuir(0, { cnpj: '12345678000195', cpf: '12345678909' }), RangeError);
  await assert.rejects(adn.distribuir(0, { cnpj: '123' }), RangeError);
  await assert.rejects(adn.distribuir(-1), RangeError);
  await assert.rejects(adn.distribuir(1.5), RangeError);
});

test('rejeição do ADN vira ErroSefin com o documento "distribuicao" no catálogo', async () => {
  // O simulador, como o real, recusa sem inscrição: sem cnpj no certificado o cliente não manda nada.
  const semCnpj = criarClienteAdn({
    certificado: { paraTls: () => cert.paraTls() },
    ambiente: 'producaoRestrita',
    url: sim.url,
    ca: sim.ca, assinatura: { raizes: [sim.ca] },
  });
  try {
    await assert.rejects(semCnpj.distribuir(0), (e: unknown) => {
      assert.ok(e instanceof ErroSefin);
      assert.equal(e.status, 400);
      assert.equal(e.operacao, 'distribuição');
      assert.match(e.erros[0]!.descricao, /REJEICAO.*sem listar o erro/);
      return true;
    });
  } finally {
    semCnpj.fechar();
  }
  const [m] = await explicarErros({ operacao: 'distribuição', erros: [{ codigo: 'E2244', descricao: 'x' }] });
  assert.equal(m!.info?.documento, 'distribuicao');
  assert.match(m!.info!.mensagem, /cnpjConsulta ou cpfConsulta/);
});

test('primeiro NSU do dia, null sem documentos', async () => {
  // O mock grava a hora real; fixa o dia para o teste não depender da data.
  for (const d of sim.distribuidos) d.DataHoraGeracao = `2026-12-21${d.DataHoraGeracao.slice(10)}`;
  assert.equal(await adn.primeiroNsu('2026-12-21'), 1);
  assert.equal(await adn.primeiroNsu(new Date('2025-01-01T12:00:00Z')), null);
  await assert.rejects(adn.primeiroNsu('21/12/2026'), RangeError);
  await assert.rejects(adn.primeiroNsu(new Date('x')), RangeError);
  // 23h de 21/12 em Brasília (02h de 22/12 em UTC) ainda é dia 21.
  sim.chamadas.length = 0;
  assert.equal(await adn.primeiroNsu(new Date('2026-12-22T02:00:00Z')), 1);
  assert.deepEqual(sim.chamadas, ['GET /contribuintes/DFe/PrimeiroNSU/2026-12-21']);
});

test('eventos de uma NFS-e: a nota e o cancelamento; vazio para chave sem documentos', async () => {
  const docs = await adn.eventosDaNfse(notas[1]!.chaveAcesso);
  assert.deepEqual(docs.map((d) => d.tipo + (d.tipoEvento ? `/${d.tipoEvento}` : '')), ['NFSE', 'EVENTO/CANCELAMENTO']);
  assert.deepEqual(await adn.eventosDaNfse(notas[0]!.chaveAcesso.slice(0, 23) + '9'.repeat(13) + notas[0]!.chaveAcesso.slice(36)), []);
  await assert.rejects(adn.eventosDaNfse('../../x'), RangeError);
});

test('E2241 (chave de outro contribuinte) é erro, não lista vazia', async () => {
  const alheia = notas[0]!.chaveAcesso.slice(0, 9) + '11222333000181' + notas[0]!.chaveAcesso.slice(23);
  await assert.rejects(adn.eventosDaNfse(alheia), (e: unknown) => e instanceof ErroSefin && e.status === 404 && e.tem('E2241'));
});

test('XML que não traz a chave dos metadados é recusado (NFS-e, evento e eventosDaNfse)', async () => {
  const [nfse, , , evento] = sim.distribuidos;
  const outra = sim.distribuidos[2]!.ChaveAcesso;
  sim.loteForcado = [{ ...nfse!, NSU: 7, ChaveAcesso: outra }];
  await assert.rejects(adn.distribuir(6), /NSU 7.*não traz a chave/);
  sim.loteForcado = [{ ...evento!, NSU: 8, ChaveAcesso: outra }];
  await assert.rejects(adn.distribuir(6), /NSU 8.*não traz a chave/);
  sim.loteForcado = [{ ...nfse!, NSU: 9, ChaveAcesso: 'x' }];
  await assert.rejects(adn.distribuir(6), /NSU 9/);
  // A chave certa escondida (comentário, data-Id) numa nota de outra chave.
  const xmlOutra = sim.distribuidos[2]!.ArquivoXml;
  const { compactar: gz, descompactar: gunzip } = await import('../src/sefin/index.ts');
  const outraXml = gunzip(xmlOutra);
  const chave = nfse!.ChaveAcesso;
  for (const xml of [
    outraXml.replace('<NFSe ', `<!--<NFSe><infNFSe Id="NFS${chave}">--><NFSe `),
    outraXml.replace('<infNFSe Id=', `<infNFSe data-Id="NFS${chave}" Id=`),
  ]) {
    sim.loteForcado = [{ ...nfse!, NSU: 10, ArquivoXml: gz(xml) }];
    await assert.rejects(adn.distribuir(6), /NSU 10.*não traz a chave/);
  }
  // Documento coerente, mas de outra chave que não a consultada.
  sim.loteForcado = [sim.distribuidos[2]!];
  await assert.rejects(adn.eventosDaNfse(notas[0]!.chaveAcesso), /outra chave/);
});

test('documento sem ArquivoXml ou com XML corrompido é erro com o NSU, não lote silenciosamente menor', async () => {
  sim.loteForcado = [{ ...sim.distribuidos[0]!, NSU: 7, ArquivoXml: compactar('<a/>').slice(0, 10) }];
  await assert.rejects(adn.distribuir(6), /NSU 7/);
  sim.loteForcado = [{ ...sim.distribuidos[0]!, NSU: 7, ArquivoXml: '' }];
  await assert.rejects(adn.distribuir(6), /NSU 7/);
});

test('falha de comunicação é repetida (consulta é segura); esgotada vira ErroComunicacao', async () => {
  sim.falhar('GET /contribuintes/DFe/0', 'reset-antes', '503');
  assert.equal((await adn.distribuir(0)).documentos.length, 4);
  assert.equal(sim.chamadas.length, 3);
  sim.falhar('GET /contribuintes/DFe/0', 'reset-antes', 'reset-antes', 'reset-antes');
  await assert.rejects(adn.distribuir(0), ErroComunicacao);
});

test('resposta grande demais é cortada', async () => {
  const pequeno = criarClienteAdn({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, limiteResposta: 1024, tentativas: 1 });
  try {
    await assert.rejects(pequeno.distribuir(0), ErroComunicacao);
  } finally {
    pequeno.fechar();
  }
});

test('parametrização municipal: convênio, alíquota, histórico, serviços, retenções, regimes', async () => {
  const p = adn.parametros;
  assert.equal((await p.convenio(3550308))?.aderenteEmissorNacional, 1);
  assert.equal(await p.convenio('1234567'), null);
  const aliq = await p.aliquota('3550308', '010101', '2026-12-21');
  assert.deepEqual(aliq, [{ incidencia: 'SIM', aliquota: 2.5, inicio: '2026-01-01T00:00:00', fim: null }]);
  assert.deepEqual(await p.historicoAliquotas('3550308', '01.01.01.000'), aliq);
  assert.deepEqual(await p.aliquota('3550308', '010201', '2026-12-21'), []);
  assert.equal((await p.servicos('3550308', new Date('2026-12-21T10:00:00Z')))[0]?.aliquota, 2.5);
  assert.deepEqual(Object.keys((await p.retencoes('3550308', '2026-12-21'))!), ['artigoSexto', 'retencoesMunicipais']);
  assert.equal(await p.regimesEspeciais('3550308', '010101000', '2026-12-21'), null);
  // O real exige o código no formato 01.01.01.000 ("nove dígitos" na mensagem); o cliente converte.
  assert.ok(sim.chamadas.includes('GET /parametrizacao/3550308/01.01.01.000/2026-12-21/aliquota'));
  await assert.rejects(p.aliquota('355030', '010101', '2026-12-21'), RangeError);
  await assert.rejects(p.aliquota('3550308', '0101', '2026-12-21'), RangeError);
  await assert.rejects(p.beneficio('3550308', '../x', '2026-12-21'), RangeError);
  assert.equal(await p.beneficio('3550308', '12345678901', '2026-12-21'), null);
});

test('404 de rota inexistente (sem corpo) é erro, não "sem documentos"', async () => {
  // url base errada: o ADN real responde 404 sem corpo.
  const errado = criarClienteAdn({ certificado: cert, ambiente: 'producaoRestrita', url: `${sim.url}/errado`, ca: sim.ca, assinatura: { raizes: [sim.ca] } });
  try {
    for (const f of [() => errado.distribuir(0), () => errado.primeiroNsu('2026-12-21'), () => errado.eventosDaNfse(notas[0]!.chaveAcesso), () => errado.parametros.convenio(3550308)])
      await assert.rejects(f(), (e: unknown) => e instanceof ErroSefin && e.status === 404 && /rota inexistente/.test(e.erros[0]!.descricao));
  } finally {
    errado.fechar();
  }
});

test('codigoServico normaliza para o formato da parametrização', () => {
  assert.equal(codigoServico('010101'), '01.01.01.000');
  assert.equal(codigoServico('010101001'), '01.01.01.001');
  assert.equal(codigoServico('01.01.01.000'), '01.01.01.000');
  assert.throws(() => codigoServico('01010'), RangeError);
});
