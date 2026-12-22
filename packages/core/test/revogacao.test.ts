import { before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarCertificado } from '../src/cert/index.ts';
import { gerarDps } from '../src/dps/index.ts';
import { criarClienteSefin, ErroAssinatura } from '../src/sefin/index.ts';
import { buscarPadrao, criarRevogacao, type BuscarRevogacao, type OpcoesRevogacao } from '../src/sign/revogacao.ts';
import { AssinaturaInvalida } from '../src/sign/verificar.ts';
import { dpsExportacao } from './exemplos.ts';
import { iniciarSimulador } from './simulador-sefin.ts';

// Cadeia de teste do scripts/gen-fixtures.sh: raiz -> AC intermediária -> folhas,
// com LCR e respostas OCSP feitas pelo próprio OpenSSL.
const dir = join(import.meta.dirname, 'fixtures', 'generated', 'revogacao');
const ler = (f: string) => readFileSync(join(dir, f));
const crt = (f: string) => new X509Certificate(ler(`${f}.crt`));
const OPENSSL = process.env.OPENSSL ?? (existsSync('/opt/homebrew/bin/openssl') ? '/opt/homebrew/bin/openssl' : 'openssl');

let raiz: X509Certificate, inter: X509Certificate, bom: X509Certificate, revogado: X509Certificate, desconhecido: X509Certificate;
before(() => {
  [raiz, inter, bom, revogado, desconhecido] = ['raiz', 'inter', 'bom', 'revogado', 'desconhecido'].map(crt) as [X509Certificate, X509Certificate, X509Certificate, X509Certificate, X509Certificate];
});
const agora = () => new Date();

/** Responde o OCSP com o OpenSSL, a partir do pedido que o SDK montou (nonce incluso). */
function ocspOpenssl(pedido: Uint8Array, rsigner = 'respondedor'): Uint8Array {
  const t = mkdtempSync(join(tmpdir(), 'ocsp-'));
  writeFileSync(join(t, 'req.der'), pedido);
  execFileSync(OPENSSL, ['ocsp', '-index', join(dir, 'index.txt'), '-CA', join(dir, 'inter.crt'), '-rsigner', join(dir, `${rsigner}.crt`), '-rkey', join(dir, `${rsigner}.key`), '-reqin', join(t, 'req.der'), '-respout', join(t, 'resp.der'), '-ndays', '1'], { stdio: 'ignore' });
  return readFileSync(join(t, 'resp.der'));
}

interface Rede {
  buscar: BuscarRevogacao;
  chamadas: string[];
}
/** OCSP pelo OpenSSL e as LCR dos arquivos; `trocar` substitui a resposta de um endereço. */
function rede(trocar: Record<string, (pedido?: Uint8Array) => Uint8Array | Promise<Uint8Array>> = {}): Rede {
  const chamadas: string[] = [];
  return {
    chamadas,
    buscar: async (url, pedido) => {
      chamadas.push(url);
      if (trocar[url]) return trocar[url]!(pedido?.corpo);
      if (url === 'http://ocsp.teste/inter') {
        assert.equal(pedido?.tipo, 'application/ocsp-request');
        return ocspOpenssl(pedido!.corpo);
      }
      if (url === 'http://lcr.teste/inter.crl') return ler('inter.crl');
      if (url === 'http://lcr.teste/raiz.crl') return ler('raiz.crl');
      throw new Error(`endereço inesperado ${url}`);
    },
  };
}

const conferir = (cadeia: X509Certificate[], r: Rede, op: OpcoesRevogacao = {}, em = agora()) => criarRevogacao({ ...op, buscar: r.buscar })(cadeia, em);
const recusa = (motivo: RegExp) => (e: unknown) => e instanceof AssinaturaInvalida && motivo.test(e.message);

test('certificado em ordem: por padrão, a LCR de cada AC da cadeia', async () => {
  const r = rede();
  await conferir([bom, inter, raiz], r);
  assert.deepEqual(r.chamadas, ['http://lcr.teste/inter.crl', 'http://lcr.teste/raiz.crl']);
});

test('OCSP primeiro: a folha pelo OCSP (respondido pelo OpenSSL, com nonce) e a AC, que não tem OCSP, pela LCR', async () => {
  const r = rede();
  await conferir([bom, inter, raiz], r, { fontes: ['ocsp', 'lcr'] });
  assert.deepEqual(r.chamadas, ['http://ocsp.teste/inter', 'http://lcr.teste/raiz.crl']);
});

test('certificado revogado é recusado, pelo OCSP e pela LCR', async () => {
  await assert.rejects(conferir([revogado, inter, raiz], rede(), { fontes: ['ocsp'] }), recusa(/certificado revogado em .*revogado\.nfse\.gov\.br/));
  const r = rede();
  await assert.rejects(conferir([revogado, inter, raiz], r, { fontes: ['lcr'] }), recusa(/certificado revogado/));
  assert.deepEqual(r.chamadas, ['http://lcr.teste/inter.crl']);
});

test('revogado depois da data avaliada (o dhProc de uma nota antiga): vale', async () => {
  await conferir([revogado, inter, raiz], rede(), {}, new Date('2001-01-01T00:00:00Z'));
});

test('OCSP que não conhece o certificado: com só OCSP, recusa; com a LCR de reserva, ela decide', async () => {
  await assert.rejects(conferir([desconhecido, inter, raiz], rede(), { fontes: ['ocsp'] }), recusa(/unknown/));
  const r = rede();
  await conferir([desconhecido, inter, raiz], r, { fontes: ['ocsp', 'lcr'] });
  assert.deepEqual(r.chamadas, ['http://ocsp.teste/inter', 'http://lcr.teste/inter.crl', 'http://lcr.teste/raiz.crl']);
});

test('resposta OCSP assinada pela própria AC vale; por quem não tem OCSPSigning, não', async () => {
  await conferir([bom, inter, raiz], rede({ 'http://ocsp.teste/inter': (p) => ocspOpenssl(p!, 'inter') }), { fontes: ['ocsp', 'lcr'] });
  const intrusa = rede({ 'http://ocsp.teste/inter': (p) => ocspOpenssl(p!, 'bom') });
  await assert.rejects(conferir([revogado, inter, raiz], intrusa, { fontes: ['ocsp'] }), recusa(/OCSPSigning/));
});

test('resposta OCSP de outro certificado, repetida (nonce de outro pedido) ou adulterada é recusada', async () => {
  const deOutro = rede({ 'http://ocsp.teste/inter': () => ler('ocsp-bom.der') });
  await assert.rejects(conferir([revogado, inter, raiz], deOutro, { fontes: ['ocsp'] }), recusa(/não traz o certificado consultado/));

  let antiga: Uint8Array | undefined;
  await conferir([bom, inter, raiz], rede({ 'http://ocsp.teste/inter': (p) => (antiga = ocspOpenssl(p!)) }), { fontes: ['ocsp', 'lcr'] });
  assert.ok(antiga);
  const repetida = rede({ 'http://ocsp.teste/inter': () => antiga! });
  await assert.rejects(conferir([bom, inter, raiz], repetida, { fontes: ['ocsp'] }), recusa(/nonce/));

  const adulterada = Buffer.from(ler('ocsp-revogado.der'));
  // Troca um byte da data de revogação (dentro do ResponseData assinado).
  // RevokedInfo: [1] { GeneralizedTime (0x18, 15 bytes), ... }.
  const i = adulterada.findIndex((b, k) => b === 0xa1 && adulterada[k + 2] === 0x18 && adulterada[k + 3] === 0x0f);
  assert.ok(i > 0);
  adulterada[i + 10]! ^= 1;
  await assert.rejects(conferir([revogado, inter, raiz], rede({ 'http://ocsp.teste/inter': () => adulterada }), { fontes: ['ocsp'] }), recusa(/assinatura não confere/));
});

test('LCR adulterada, de outra AC ou vencida é recusada', async () => {
  const adulterada = Buffer.from(ler('inter.crl'));
  adulterada[adulterada.length - 300]! ^= 1;
  await assert.rejects(conferir([revogado, inter, raiz], rede({ 'http://lcr.teste/inter.crl': () => adulterada }), { fontes: ['lcr'] }), recusa(/LCR/));
  await assert.rejects(conferir([bom, inter, raiz], rede({ 'http://lcr.teste/inter.crl': () => ler('raiz.crl') }), { fontes: ['lcr'] }), recusa(/LCR/));

  mock.timers.enable({ apis: ['Date'], now: new Date('2040-01-01T00:00:00Z') });
  try {
    await assert.rejects(conferir([bom, inter, raiz], rede(), { fontes: ['lcr'] }, new Date('2030-01-01T00:00:00Z')), recusa(/LCR vencida/));
    await assert.rejects(conferir([bom, inter, raiz], rede({ 'http://ocsp.teste/inter': () => ler('ocsp-bom.der') }), { fontes: ['ocsp'] }), recusa(/vencida|fora da validade/));
  } finally {
    mock.timers.reset();
  }
});

test('falha fechada: sem rede, a conferência falha; o erro não fica no cache e a resposta boa fica', async () => {
  let fora = true;
  const r = rede({ 'http://ocsp.teste/inter': (p) => (fora ? Promise.reject(new Error('ECONNREFUSED')) : ocspOpenssl(p!)), 'http://lcr.teste/inter.crl': () => Promise.reject(new Error('ECONNREFUSED')) });
  const rev = criarRevogacao({ buscar: r.buscar });
  await assert.rejects(rev([bom, inter, raiz], agora()), recusa(/não foi possível conferir a revogação de bom\.nfse\.gov\.br: .*ECONNREFUSED/));
  fora = false;
  await rev([bom, inter, raiz], agora());
  const antes = r.chamadas.length;
  await rev([bom, inter, raiz], agora());
  assert.equal(r.chamadas.length, antes, 'a segunda conferência sai do cache');
});

test('opções inválidas são recusadas na criação', () => {
  assert.throws(() => criarRevogacao({ fontes: [] }), TypeError);
  assert.throws(() => criarRevogacao({ fontes: ['crl' as 'lcr'] }), TypeError);
});

test('cliente SEFIN com revogacao ligada: certificado sem endereço de OCSP nem de LCR derruba a conferência (ErroAssinatura)', async () => {
  const fixtures = join(import.meta.dirname, 'fixtures', 'generated');
  const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
  const cert = await carregarCertificado({ arquivo: join(fixtures, 'moderno-aes256-sha256.pfx'), senha });
  const sim = await iniciarSimulador();
  const buscas: string[] = [];
  const cliente = criarClienteSefin({
    certificado: cert,
    ambiente: 'producaoRestrita',
    url: sim.url,
    ca: sim.ca,
    assinatura: { raizes: [sim.ca], revogacao: { buscar: async (u) => (buscas.push(u), new Uint8Array()) } },
    timeoutMs: 2000,
    espera: () => 10,
  });
  try {
    const Id = dpsExportacao.Id.slice(0, -15) + '000000000000777';
    const xml = await gerarDps('1.02', { ...dpsExportacao, Id, nDPS: '777' }, { certificado: cert });
    await assert.rejects(cliente.emitir(xml), (e) => e instanceof ErroAssinatura && /revogação.*não traz endereço/.test(e.message));
    assert.deepEqual(buscas, []);
  } finally {
    cliente.fechar();
    await sim.fechar();
  }
});

test('cache separa AC com o mesmo nome e chaves diferentes (o mesmo número de série nas duas)', async () => {
  const gemea = crt('gemea');
  const gemeo = crt('gemeo');
  assert.equal(gemea.subject, inter.subject);
  assert.equal(gemeo.serialNumber, bom.serialNumber);
  const r = rede({ 'http://lcr.teste/gemea.crl': () => ler('gemea.crl') });
  const rev = criarRevogacao({ buscar: r.buscar });
  await rev([bom, inter, raiz], agora());
  await assert.rejects(rev([gemeo, gemea, raiz], agora()), recusa(/certificado revogado.*gemeo/));
});

test('resposta OCSP sem nonce: vale se recente; com mais de 24 h, é recusada', async () => {
  const semNonce = () => rede({ 'http://ocsp.teste/inter': () => ler('ocsp-bom.der') });
  await conferir([bom, inter, raiz], semNonce(), { fontes: ['ocsp', 'lcr'] });
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 25 * 3600_000 });
  try {
    await assert.rejects(conferir([bom, inter, raiz], semNonce(), { fontes: ['ocsp'] }), recusa(/sem nonce e antiga demais/));
  } finally {
    mock.timers.reset();
  }
});

test('busca padrão: devolve o corpo, recusa redirecionamento, HTTP de erro e corpo grande demais', async () => {
  const srv = createServer((req, res) => {
    if (req.url === '/ok') return res.end(Buffer.from([1, 2, 3]));
    if (req.url === '/redireciona') return res.writeHead(302, { location: '/ok' }).end();
    if (req.url === '/grande') return res.writeHead(200, { 'content-length': String(5 * 1024 * 1024) }).end();
    if (req.url === '/fluxo') {
      res.writeHead(200);
      const bloco = Buffer.alloc(1024 * 1024);
      for (let i = 0; i < 5; i++) res.write(bloco);
      return res.end();
    }
    res.writeHead(500).end();
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const buscar = buscarPadrao(2000);
  try {
    assert.deepEqual([...(await buscar(`${base}/ok`))], [1, 2, 3]);
    await assert.rejects(buscar(`${base}/redireciona`));
    await assert.rejects(buscar(`${base}/erro`), /HTTP 500/);
    await assert.rejects(buscar(`${base}/grande`), /grande demais/);
    // Sem content-length, o limite vale na leitura.
    await assert.rejects(buscar(`${base}/fluxo`), /grande demais/);
  } finally {
    srv.closeAllConnections();
    await new Promise((r) => srv.close(r));
  }
});
