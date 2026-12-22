import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarCertificado, type CertificadoA1 } from '../src/cert/index.ts';
import { gerarDps, gerarPedidoEvento } from '../src/dps/index.ts';
import { criarClienteSefin, ENDERECOS, ErroComunicacao, ErroSefin, type ClienteSefin } from '../src/sefin/index.ts';
import { dpsExportacao } from './exemplos.ts';
import { iniciarSimulador, type Simulador } from './simulador-sefin.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
let cert: CertificadoA1;
let sim: Simulador;
let cliente: ClienteSefin;
let n = 0;

/** DPS assinada com número novo a cada chamada (ou o informado). */
async function dps(numero = ++n, xDescServ = 'Serviço de teste'): Promise<string> {
  const Id = dpsExportacao.Id.slice(0, -15) + String(numero).padStart(15, '0');
  return gerarDps(
    '1.02',
    { ...dpsExportacao, Id, nDPS: String(numero), serv: { ...dpsExportacao.serv, cServ: { ...dpsExportacao.serv.cServ, xDescServ } } },
    { certificado: cert },
  );
}
const idDe = (xml: string) => /Id="(DPS\d{42})"/.exec(xml)![1]!;

before(async () => {
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  cert = await carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
  sim = await iniciarSimulador();
  cliente = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, timeoutMs: 500, espera: () => 10 });
});
after(async () => {
  cliente.fechar();
  await sim.fechar();
});
beforeEach(() => {
  sim.chamadas.length = 0;
  sim.regra = undefined;
  sim.adulterar = undefined;
  sim.adulterarEvento = undefined;
});

test('endereços oficiais por ambiente e versão', () => {
  assert.equal(ENDERECOS.producao['1.02'], 'https://sefin.nfse.gov.br/v2');
  assert.equal(ENDERECOS.producao['1.01'], 'https://sefin.nfse.gov.br/SefinNacional');
});

test('emite e devolve a NFS-e com a DPS dentro', async () => {
  const xml = await dps();
  const nota = await cliente.emitir(xml);
  assert.equal(nota.recuperada, false);
  assert.equal(nota.idDps, idDe(xml));
  assert.equal(nota.chaveAcesso.length, 50);
  // A infDPS vem byte a byte; o bloco Signature da DPS, reserializado com tags autofechadas (como na real).
  const inf = (x: string) => x.slice(x.indexOf('<infDPS'), x.indexOf('</infDPS>'));
  assert.equal(inf(nota.nfseXml), inf(xml));
  assert.match(nota.nfseXml, /<CanonicalizationMethod Algorithm="[^"]+" \/>/);
  assert.equal(nota.tipoAmbiente, 2);
  assert.deepEqual(sim.chamadas, ['POST /nfse']);
});

test('rejeição vira ErroSefin com os códigos (lidos sem diferenciar caixa)', async () => {
  sim.regra = () => [{ Codigo: 'E0187', Descricao: 'Tomador obrigatório' }];
  await assert.rejects(cliente.emitir(await dps()), (e: unknown) => {
    assert.ok(e instanceof ErroSefin);
    assert.equal(e.status, 400);
    assert.ok(e.tem('E0187'));
    assert.deepEqual(e.erros, [{ codigo: 'E0187', descricao: 'Tomador obrigatório' }]);
    assert.match(e.message, /E0187: Tomador obrigatório/);
    return true;
  });
  assert.deepEqual(sim.chamadas, ['POST /nfse'], 'rejeição não se repete');
});

test('resposta perdida depois de processar: recupera a nota, sem duplicar', async () => {
  const xml = await dps();
  sim.falhar('POST /nfse', 'reset-depois');
  const antes = sim.notas.size;
  const nota = await cliente.emitir(xml);
  assert.equal(nota.recuperada, true);
  assert.equal(sim.notas.size, antes + 1);
  assert.deepEqual(sim.chamadas, ['POST /nfse', `GET /dps/${idDe(xml).slice(3)}`, `GET /nfse/${nota.chaveAcesso}`]);
});

test('conexão cortada antes de processar: consulta, não acha e reenvia', async () => {
  const xml = await dps();
  sim.falhar('POST /nfse', 'reset-antes');
  const nota = await cliente.emitir(xml);
  assert.equal(nota.recuperada, false);
  assert.deepEqual(sim.chamadas, ['POST /nfse', `GET /dps/${idDe(xml).slice(3)}`, 'POST /nfse']);
});

test('503 e prazo esgotado também são recuperados', async () => {
  for (const falha of ['503-depois', 'lento'] as const) {
    sim.chamadas.length = 0;
    const xml = await dps();
    sim.falhar('POST /nfse', falha);
    const nota = await cliente.emitir(xml);
    assert.equal(nota.recuperada, true, falha);
    assert.equal(sim.chamadas[1], `GET /dps/${idDe(xml).slice(3)}`, falha);
  }
});

test('503 sem processar: consulta e reenvia', async () => {
  const xml = await dps();
  sim.falhar('POST /nfse', '503');
  const nota = await cliente.emitir(xml);
  assert.equal(nota.recuperada, false);
  assert.deepEqual(sim.chamadas, ['POST /nfse', `GET /dps/${idDe(xml).slice(3)}`, 'POST /nfse']);
});

test('consulta falhando após resposta perdida: não reenvia às cegas', async () => {
  const xml = await dps();
  sim.falhar('POST /nfse', 'reset-depois');
  sim.falhar('GET /dps', 'reset-antes');
  const nota = await cliente.emitir(xml);
  assert.equal(nota.recuperada, true);
  assert.deepEqual(sim.chamadas, ['POST /nfse', `GET /dps/${idDe(xml).slice(3)}`, `GET /dps/${idDe(xml).slice(3)}`, `GET /nfse/${nota.chaveAcesso}`]);
});

test('reenviar a mesma DPS (E0014) devolve a nota existente', async () => {
  const xml = await dps();
  const primeira = await cliente.emitir(xml);
  const segunda = await cliente.emitir(xml);
  assert.equal(segunda.chaveAcesso, primeira.chaveAcesso);
  assert.equal(segunda.recuperada, true);
});

test('outra DPS com a mesma série e número: conflito, não devolve a nota alheia', async () => {
  const numero = ++n;
  const original = await cliente.emitir(await dps(numero, 'Serviço A'));
  await assert.rejects(cliente.emitir(await dps(numero, 'Serviço B')), (e: unknown) => {
    assert.ok(e instanceof ErroSefin);
    assert.ok(e.tem('E0014'));
    assert.match(e.message, new RegExp(`outra DPS.*${original.chaveAcesso}`));
    return true;
  });
});

test('resposta de sucesso que não corresponde à DPS enviada é recusada', async () => {
  const outra = (await cliente.emitir(await dps())).nfseXml;
  sim.adulterar = (r) => ({ ...r, xml: outra.replace(/Id="NFS[0-9A-Z]{50}"/, `Id="NFS${r.chaveAcesso}"`) });
  await assert.rejects(cliente.emitir(await dps()), (e: unknown) => {
    assert.ok(e instanceof ErroSefin && e.tem('divergencia'));
    assert.match(e.message, /não contém a DPS enviada/);
    return true;
  });
  sim.adulterar = (r) => ({ ...r, chaveAcesso: r.chaveAcesso.slice(0, -1) + (r.chaveAcesso.endsWith('0') ? '1' : '0') });
  await assert.rejects(cliente.emitir(await dps()), (e: unknown) => e instanceof ErroSefin && /chave de acesso devolvida/.test(e.message));

  // Chave com metacaracteres de regex (ReDoS) é recusada pelo formato, em tempo constante.
  sim.adulterar = (r) => ({ ...r, chaveAcesso: '(a+)+z' });
  const t0 = performance.now();
  await assert.rejects(cliente.emitir(await dps()), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia'));
  assert.ok(performance.now() - t0 < 1000);

  // Mesmo digest declarado, conteúdo diferente: a infDPS é comparada byte a byte.
  sim.adulterar = (r) => ({ ...r, xml: r.xml.replace('Serviço de teste', 'Serviço trocado') });
  await assert.rejects(cliente.emitir(await dps()), (e: unknown) => e instanceof ErroSefin && /não contém a DPS enviada/.test(e.message));
});

test('Id ou DPS escondidos (comentário, CDATA, atributo, outro elemento) não enganam a conferência', async () => {
  // Nota de outra DPS, com o Id trocado para a chave da resposta.
  const outra = (await cliente.emitir(await dps())).nfseXml;
  const comChave = (r: { chaveAcesso: string }) => outra.replace(/Id="NFS[0-9A-Z]{50}"/, `Id="NFS${r.chaveAcesso}"`);
  const dpsDe = (x: string) => x.slice(x.indexOf('<DPS'), x.indexOf('</DPS>') + '</DPS>'.length);
  const ataques: [string, (r: { chaveAcesso: string; xml: string }) => string][] = [
    ['DPS enviada num comentário, antes da DPS de verdade', (r) => comChave(r).replace('<DPS', `<!--${dpsDe(r.xml)}--><DPS`)],
    ['DPS enviada num CDATA', (r) => comChave(r).replace('<DPS', `<x><![CDATA[${dpsDe(r.xml)}]]></x><DPS`)],
    ['Id certo num comentário antes da raiz', (r) => outra.replace('<NFSe ', `<!--<NFSe><infNFSe Id="NFS${r.chaveAcesso}">--><NFSe `)],
    ['Id certo num atributo data-Id', (r) => outra.replace('<infNFSe Id=', `<infNFSe data-Id="NFS${r.chaveAcesso}" Id=`)],
    ['Id certo noutro elemento', (r) => r.xml.replace(/<infNFSe Id="NFS[0-9A-Z]{50}">/, `<infNFSe><outro Id="NFS${r.chaveAcesso}"/>`)],
    ['segunda infDPS', (r) => r.xml.replace('</infNFSe>', `${dpsDe(outra)}</infNFSe>`)],
  ];
  for (const [nome, ataque] of ataques) {
    sim.adulterar = (r) => ({ ...r, xml: ataque(r) });
    await assert.rejects(cliente.emitir(await dps()), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia'), nome);
  }
});

test('a conferência tolera a reserialização do bloco Signature feita pela SEFIN', async () => {
  // A SEFIN real devolve <CanonicalizationMethod ... /> autofechado e sem espaço entre tags.
  sim.adulterar = (r) => ({ ...r, xml: r.xml.replace(/<(CanonicalizationMethod|SignatureMethod|Transform|DigestMethod)( [^>]*)><\/\1>/g, '<$1$2 />') });
  const nota = await cliente.emitir(await dps());
  assert.match(nota.nfseXml, /<CanonicalizationMethod [^>]+ \/>/);
});

test('esgota as tentativas: ErroComunicacao diz se pode ter sido processada', async () => {
  const xml = await dps();
  sim.falhar('POST /nfse', '503', '503', '503');
  await assert.rejects(cliente.emitir(xml), (e: unknown) => {
    assert.ok(e instanceof ErroComunicacao);
    assert.equal(e.enviado, true);
    assert.match(e.message, /3 tentativa\(s\).*consultarDps/);
    return true;
  });

  const fora = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: 'https://127.0.0.1:9', tentativas: 2, espera: () => 1 });
  await assert.rejects(fora.emitir(xml), (e: unknown) => e instanceof ErroComunicacao && e.enviado === false);
  fora.fechar();
});

test('consultas: DPS, HEAD e NFS-e, com null quando não existe', async () => {
  const xml = await dps();
  assert.equal(await cliente.consultarDps(idDe(xml)), null);
  assert.equal(await cliente.existeDps(idDe(xml)), false);
  const nota = await cliente.emitir(xml);
  assert.equal((await cliente.consultarDps(idDe(xml)))?.chaveAcesso, nota.chaveAcesso);
  assert.equal(await cliente.existeDps(idDe(xml)), true);
  assert.equal((await cliente.consultarNfse(nota.chaveAcesso))?.nfseXml, nota.nfseXml);
  assert.equal(await cliente.consultarNfse('0'.repeat(50)), null);
  await assert.rejects(cliente.consultarNfse('123'), RangeError);
  await assert.rejects(cliente.consultarDps('DPS123'), RangeError);
  assert.equal((await cliente.consultarDps(idDe(xml).slice(3)))?.idDps, idDe(xml), 'aceita sem o prefixo');
});

test('cancelamento: registra e consulta o evento', async () => {
  const nota = await cliente.emitir(await dps());
  const pedido = await gerarPedidoEvento(
    '1.02',
    {
      Id: `PRE${nota.chaveAcesso}101101`,
      tpAmb: '2',
      verAplic: 'nfse-lite-teste',
      dhEvento: '2026-12-21T18:00:00-03:00',
      CNPJAutor: '12345678000195',
      chNFSe: nota.chaveAcesso,
      e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Erro na emissão da nota de teste.' },
    },
    { certificado: cert },
  );
  const ev = await cliente.registrarEvento(nota.chaveAcesso, pedido);
  assert.match(ev.eventoXml, /<infEvento Id="EVT/);
  const consulta = await cliente.consultarEvento(nota.chaveAcesso, 'e101101');
  assert.equal(consulta?.eventoXml, ev.eventoXml);
  assert.equal(consulta?.dataHoraRecebimento, '2026-12-21T18:38:01.34');
  assert.equal(await cliente.consultarEvento(nota.chaveAcesso, 105102), null);
  assert.equal(ev.recuperado, false);
  // Reenvio do mesmo pedido: devolve o registrado, conferido.
  const de_novo = await cliente.registrarEvento(nota.chaveAcesso, pedido);
  assert.equal(de_novo.recuperado, true);
  assert.equal(de_novo.eventoXml, ev.eventoXml);
  // Outro pedido para a mesma nota: a recusa da SEFIN sobe.
  const outro = await pedidoCancelamento(nota.chaveAcesso, '2026-12-21T18:05:00-03:00');
  await assert.rejects(cliente.registrarEvento(nota.chaveAcesso, outro), (e: unknown) => e instanceof ErroSefin && e.tem('E0840'));
  // Pedido de outra chave: recusado antes de enviar.
  await assert.rejects(cliente.registrarEvento('0'.repeat(50), pedido), RangeError);
});

async function pedidoCancelamento(chave: string, dhEvento = '2026-12-21T18:00:00-03:00'): Promise<string> {
  return gerarPedidoEvento(
    '1.02',
    {
      Id: `PRE${chave}101101`,
      tpAmb: '2',
      verAplic: 'nfse-lite-teste',
      dhEvento,
      CNPJAutor: '12345678000195',
      chNFSe: chave,
      e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Erro na emissão da nota de teste.' },
    },
    { certificado: cert },
  );
}

test('registro de evento: resposta perdida é recuperada pela consulta, sem registrar de novo', async () => {
  const nota = await cliente.emitir(await dps());
  const pedido = await pedidoCancelamento(nota.chaveAcesso);
  sim.falhar('POST /nfse', 'reset-depois');
  const ev = await cliente.registrarEvento(nota.chaveAcesso, pedido);
  assert.equal(ev.recuperado, true);
  assert.deepEqual(
    sim.chamadas.filter((c) => c.includes('/eventos')).map((c) => c.replace(/[0-9A-Z]{50}/, 'CH')),
    ['POST /nfse/CH/eventos', 'GET /nfse/CH/eventos/101101/1'],
  );
});

test('evento devolvido que não é desta chave, tipo ou pedido é recusado', async () => {
  const [a, b] = [await cliente.emitir(await dps()), await cliente.emitir(await dps())];
  const pedA = await pedidoCancelamento(a.chaveAcesso);
  const evB = await cliente.registrarEvento(b.chaveAcesso, await pedidoCancelamento(b.chaveAcesso));
  // A consulta de A devolve o evento de B.
  sim.adulterarEvento = () => evB.eventoXml;
  await assert.rejects(cliente.registrarEvento(a.chaveAcesso, pedA), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia'));
  sim.adulterarEvento = undefined;
  const evA = await cliente.registrarEvento(a.chaveAcesso, pedA);
  sim.adulterarEvento = () => evB.eventoXml;
  await assert.rejects(cliente.consultarEvento(a.chaveAcesso, 101101), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia'));
  // Mesmo Id, mas o pedido dentro trocado (outro dhEvento): consulta passa, recuperação não.
  sim.adulterarEvento = () => evA.eventoXml.replace('2026-12-21T18:00:00-03:00', '2026-12-21T18:00:01-03:00');
  assert.ok(await cliente.consultarEvento(a.chaveAcesso, 101101));
  await assert.rejects(cliente.registrarEvento(a.chaveAcesso, pedA), (e: unknown) => e instanceof ErroSefin && e.tem('E0840'));
  // Evento com o pedido escondido num comentário.
  sim.adulterarEvento = () => evB.eventoXml.replace('</infEvento>', `<!--${pedA}--></infEvento>`);
  await assert.rejects(cliente.consultarEvento(b.chaveAcesso, 101101), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia'));
  sim.adulterarEvento = undefined;
});

test('substituição: emite a substituta e confere o e105102 que a SEFIN registra na original', async () => {
  const original = await cliente.emitir(await dps());
  const xml = await dpsSubstituta(original.chaveAcesso);
  const nova = await cliente.substituir(xml);
  assert.equal(nova.substituida, original.chaveAcesso);
  assert.notEqual(nova.chaveAcesso, original.chaveAcesso);
  assert.equal(nova.recuperada, false);
  assert.match(nova.evento!.eventoXml, new RegExp(`<chSubstituta>${nova.chaveAcesso}</chSubstituta>`));
  // Reenvio: a mesma substituta, recuperada (idempotente).
  const de_novo = await cliente.substituir(xml);
  assert.equal(de_novo.recuperada, true);
  assert.equal(de_novo.chaveAcesso, nova.chaveAcesso);
  // Substituir de novo a mesma original, com outra DPS: E0046.
  await assert.rejects(cliente.substituir(await dpsSubstituta(original.chaveAcesso)), (e: unknown) => e instanceof ErroSefin && e.tem('E0046'));
  // Original inexistente: E0044. DPS sem subst: erro local.
  await assert.rejects(cliente.substituir(await dpsSubstituta('3'.repeat(50))), (e: unknown) => e instanceof ErroSefin && e.tem('E0044'));
  await assert.rejects(cliente.substituir(await dps()), RangeError);
});

test('substituição: falha de rede na conferência do e105102 não esconde a nota emitida', async () => {
  const original = await cliente.emitir(await dps());
  sim.falhar('GET /nfse', 'reset-antes'); // a consulta do evento não repete
  const nova = await cliente.substituir(await dpsSubstituta(original.chaveAcesso));
  assert.equal(nova.substituida, original.chaveAcesso);
  assert.equal(nova.evento, null);
  assert.ok(await cliente.consultarEvento(original.chaveAcesso, 105102));
});

test('substituição: evento na original que aponta para outra nota é recusado', async () => {
  const original = await cliente.emitir(await dps());
  sim.adulterarEvento = (xml) => xml.replace(/<chSubstituta>[0-9A-Z]{50}<\/chSubstituta>/, `<chSubstituta>${original.chaveAcesso}</chSubstituta>`);
  await assert.rejects(cliente.substituir(await dpsSubstituta(original.chaveAcesso)), (e: unknown) => e instanceof ErroSefin && e.tem('divergencia') && /substituída por outra/.test(e.message));
  sim.adulterarEvento = undefined;
});

async function dpsSubstituta(chSubstda: string): Promise<string> {
  const numero = ++n;
  const Id = dpsExportacao.Id.slice(0, -15) + String(numero).padStart(15, '0');
  return gerarDps(
    '1.02',
    { ...dpsExportacao, Id, nDPS: String(numero), subst: { chSubstda, cMotivo: '99', xMotivo: 'Substituição de teste do nfse-lite.' } },
    { certificado: cert },
  );
}

test('descompactar aceita gzip em base64, base64 duplo e XML puro', async () => {
  const { compactar, descompactar } = await import('../src/sefin/index.ts');
  const xml = '<a>ç</a>';
  assert.equal(descompactar(compactar(xml)), xml);
  assert.equal(descompactar(Buffer.from(compactar(xml)).toString('base64')), xml);
  assert.equal(descompactar(Buffer.from(xml).toString('base64')), xml);
  assert.throws(() => descompactar(Buffer.from('nada').toString('base64')), /não é XML/);
});

test('resposta acima do limite é cortada, com e sem Content-Length', async () => {
  const pequeno = criarClienteSefin({ certificado: cert, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, limiteResposta: 1024 * 1024 });
  for (const falha of ['gigante', 'gigante-sem-tamanho'] as const) {
    sim.falhar('GET /nfse', falha);
    await assert.rejects(pequeno.consultarNfse('0'.repeat(50)), (e: unknown) => e instanceof ErroComunicacao && /limite/.test(e.message), falha);
  }
  pequeno.fechar();
});

test('bomba de gzip não estoura a memória', async () => {
  const { gzipSync } = await import('node:zlib');
  const { descompactar } = await import('../src/sefin/index.ts');
  const bomba = gzipSync(Buffer.alloc(64 * 1024 * 1024, 0x3c)).toString('base64'); // 64 MB -> ~64 KB
  assert.ok(bomba.length < 200 * 1024);
  assert.throws(() => descompactar(bomba), /passa do limite/);
});

test('reaproveita a conexão TLS entre chamadas', async () => {
  const antes = sim.conexoes;
  for (let i = 0; i < 5; i++) await cliente.consultarNfse('0'.repeat(50));
  assert.ok(sim.conexoes - antes <= 1, `${sim.conexoes - antes} handshakes para 5 chamadas`);
});

test('sem certificado de cliente válido, a conexão é recusada', async () => {
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  const ecpf = await carregarCertificado({ arquivo: join(fixtures, 'outros', 'ecpf.pfx'), senha });
  // Outro certificado da mesma AC passa no TLS; sem certificado, não.
  const ok = criarClienteSefin({ certificado: ecpf, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] } });
  assert.equal(await ok.consultarNfse('0'.repeat(50)), null);
  ok.fechar();
  const semCert = criarClienteSefin({ certificado: { key: '', cert: '' }, ambiente: 'producaoRestrita', url: sim.url, ca: sim.ca, assinatura: { raizes: [sim.ca] }, tentativas: 1 });
  await assert.rejects(semCert.consultarNfse('0'.repeat(50)), ErroComunicacao);
  semCert.fechar();
});

let temXmllint = true;
try {
  execFileSync('xmllint', ['--version'], { stdio: 'ignore' });
} catch {
  temXmllint = false;
}
function validaNoXsd(xsd: string, xml: string): string {
  const f = join(mkdtempSync(join(tmpdir(), 'nfse-lite-mock-')), 'doc.xml');
  writeFileSync(f, xml);
  try {
    return execFileSync('xmllint', ['--noout', '--schema', join(import.meta.dirname, '..', '..', '..', 'spec', 'xsd', '1.02', xsd), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || 'validates';
  } catch (err) {
    return String((err as { stderr?: string }).stderr);
  }
}

test('o mock devolve NFS-e e eventos válidos no XSD 1.02', { skip: !temXmllint && 'xmllint ausente' }, async () => {
  const nota = await cliente.emitir(await dps());
  assert.match(validaNoXsd('NFSe_v1.02.xsd', nota.nfseXml), /validates/);
  const cancel = await cliente.registrarEvento(nota.chaveAcesso, await pedidoCancelamento(nota.chaveAcesso));
  assert.match(validaNoXsd('evento_v1.02.xsd', cancel.eventoXml), /validates/);
  // O e105102 que a SEFIN gera sozinha na substituição.
  const original = await cliente.emitir(await dps());
  const r = await cliente.substituir(await dpsSubstituta(original.chaveAcesso));
  assert.match(validaNoXsd('NFSe_v1.02.xsd', r.nfseXml), /validates/);
  assert.match(validaNoXsd('evento_v1.02.xsd', r.evento!.eventoXml), /validates/);
});
