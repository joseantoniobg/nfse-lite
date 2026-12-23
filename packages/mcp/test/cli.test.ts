import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iniciarSimulador, type Simulador } from '../../core/test/simulador-sefin.ts';
import { configuracao } from '../src/configuracao.ts';
import { VERSAO } from '../src/versao.ts';

const raiz = join(import.meta.dirname, '..');
const cli = join(raiz, 'src', 'cli.ts');
const fixtures = join(raiz, '..', 'core', 'test', 'fixtures', 'generated');
const { senha } = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8')) as { senha: string };
const pfx = join(fixtures, 'moderno-aes256-sha256.pfx');

const K = 'io.modelcontextprotocol/';
const META = { [`${K}protocolVersion`]: '2026-07-28', [`${K}clientCapabilities`]: {}, [`${K}clientInfo`]: { name: 'teste', version: '0' } };

interface Saida {
  codigo: number | null;
  stdout: string;
  stderr: string;
}

/** Roda a CLI com um ambiente limpo (nada do NFSE_* de quem roda os testes) e fecha a entrada no fim. */
function rodar(args: string[], env: Record<string, string>, entrada = ''): Promise<Saida> {
  return new Promise((resolve, reject) => {
    const limpo = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('NFSE_')));
    const p = spawn(process.execPath, [cli, ...args], { env: { ...limpo, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    p.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    p.on('error', reject);
    p.on('close', (codigo) => resolve({ codigo, stdout, stderr }));
    p.stdin.end(entrada);
  });
}
const linhas = (msgs: unknown[]) => msgs.map((m) => `${JSON.stringify(m)}\n`).join('');
const respostas = (s: Saida) =>
  s.stdout
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { id: number; result?: Record<string, any>; error?: { code: number } });
const chamada = (id: number, name: string, argumentos: Record<string, unknown> = {}) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: argumentos, _meta: META } });

test('a versão do código é a do package.json', () => {
  const pkg = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')) as { version: string; bin: Record<string, string>; dependencies?: unknown };
  assert.equal(VERSAO, pkg.version);
  assert.deepEqual(pkg.bin, { 'nfse-lite-mcp': 'dist/mcp/src/cli.js' });
  assert.equal(pkg.dependencies, undefined);
});

test('configuracao: padrões, certificado e ambiente', () => {
  assert.deepEqual(configuracao({}), { ambiente: 'producao' });
  assert.deepEqual(configuracao({ NFSE_AMBIENTE: 'producaoRestrita', NFSE_CERT_ARQUIVO: '/x/a.pfx', NFSE_CERT_SENHA: 's' }), {
    ambiente: 'producaoRestrita',
    certificado: { arquivo: '/x/a.pfx', senha: 's' },
  });
  // Senha vazia é uma senha: há .pfx assim.
  assert.deepEqual(configuracao({ NFSE_CERT_ARQUIVO: 'a.pfx', NFSE_CERT_SENHA: '' }).certificado, { arquivo: 'a.pfx', senha: '' });
  assert.throws(() => configuracao({ NFSE_AMBIENTE: 'homologacao' }), /NFSE_AMBIENTE deve ser producao ou producaoRestrita/);
  assert.throws(() => configuracao({ NFSE_CERT_ARQUIVO: 'a.pfx' }), /falta NFSE_CERT_SENHA/);
  assert.throws(() => configuracao({ NFSE_CERT_SENHA: 'segredo-123' }), (e: Error) => /falta NFSE_CERT_ARQUIVO/.test(e.message) && !e.message.includes('segredo-123'));
});

test('configuracao: o simulador exige https e a AC, e nunca fica em produção', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nfse-mcp-'));
  try {
    const ca = join(dir, 'ca.pem');
    writeFileSync(ca, 'PEM');
    assert.deepEqual(configuracao({ NFSE_AMBIENTE: 'producao', NFSE_SIMULADOR_URL: 'https://localhost:8443', NFSE_SIMULADOR_CA: ca }), {
      ambiente: 'producaoRestrita',
      simulador: { url: 'https://localhost:8443', ca: 'PEM' },
    });
    assert.throws(() => configuracao({ NFSE_SIMULADOR_URL: 'http://localhost:8443', NFSE_SIMULADOR_CA: ca }), /https/);
    assert.throws(() => configuracao({ NFSE_SIMULADOR_URL: 'https://localhost:8443' }), /exige NFSE_SIMULADOR_CA/);
    assert.throws(() => configuracao({ NFSE_SIMULADOR_CA: ca }), /falta NFSE_SIMULADOR_URL/);
    assert.throws(() => configuracao({ NFSE_SIMULADOR_URL: 'https://localhost:8443', NFSE_SIMULADOR_CA: join(dir, 'nao-existe') }), /não foi possível ler NFSE_SIMULADOR_CA \(ENOENT\)/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('--version e --help não iniciam o servidor; argumento desconhecido sai com 2', async () => {
  assert.deepEqual(await rodar(['--version'], {}), { codigo: 0, stdout: `${VERSAO}\n`, stderr: '' });
  const ajuda = await rodar(['--help'], {});
  assert.equal(ajuda.codigo, 0);
  assert.match(ajuda.stdout, /NFSE_CERT_ARQUIVO/);
  assert.equal((await rodar(['--emitir'], {})).codigo, 2);
});

test('configuração inválida: sai com 2, explica no stderr e não mostra a senha', async () => {
  const r = await rodar([], { NFSE_CERT_SENHA: 'segredo-123', NFSE_AMBIENTE: 'producao' });
  assert.equal(r.codigo, 2);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /nfse-lite-mcp: NFSE_CERT_SENHA está definida, mas falta NFSE_CERT_ARQUIVO/);
  assert.ok(!r.stderr.includes('segredo-123'));
});

test('sem certificado: sessão por stdio com cliente atual, só JSON no stdout, e encerra quando a entrada fecha', async () => {
  const r = await rodar(
    [],
    {},
    linhas([
      { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: META } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: META } },
      chamada(3, 'explicar_erro', { codigos: ['E0014'] }),
      chamada(4, 'consultar_dps', { idDps: '3'.repeat(42) }),
      chamada(5, 'situacao'),
    ]),
  );
  assert.equal(r.codigo, 0, r.stderr);
  const porId = new Map(respostas(r).map((x) => [x.id, x]));
  assert.equal(porId.size, 5);
  assert.deepEqual(porId.get(1)!.result!._meta[`${K}serverInfo`], { name: 'nfse-lite', title: 'NFS-e Nacional (nfse-lite)', version: VERSAO });
  assert.match(porId.get(1)!.result!.instructions, /só de leitura/);
  assert.equal(porId.get(2)!.result!.tools.length, 9);
  assert.equal(porId.get(3)!.result!.structuredContent.erros[0].conhecido, true);
  assert.equal(porId.get(4)!.result!.isError, true);
  assert.match(porId.get(4)!.result!.content[0].text, /NFSE_CERT_ARQUIVO/);
  assert.equal(porId.get(5)!.result!.structuredContent.certificado, null);
  assert.match(r.stderr, /no ar: producao, sem certificado/);
});

test('cliente anterior (initialize) também é atendido', async () => {
  const r = await rodar(
    [],
    {},
    linhas([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'antigo', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'exige_ibscbs', arguments: { competencia: '2027-01-15', cTribNac: '01.01.01', opSimpNac: '1' } } },
    ]),
  );
  assert.equal(r.codigo, 0, r.stderr);
  const porId = new Map(respostas(r).map((x) => [x.id, x]));
  assert.equal(porId.get(1)!.result!.protocolVersion, '2025-06-18');
  assert.equal(porId.get(1)!.result!.serverInfo.name, 'nfse-lite');
  assert.equal(porId.get(2)!.result!.tools.length, 9);
  assert.equal(typeof porId.get(3)!.result!.structuredContent.exigido, 'boolean');
});

// ---------- com certificado, contra o simulador ----------

let sim: Simulador;
let dir: string;
before(async () => {
  sim = await iniciarSimulador();
  dir = mkdtempSync(join(tmpdir(), 'nfse-mcp-'));
  writeFileSync(join(dir, 'ca.pem'), sim.ca);
});
after(async () => {
  rmSync(dir, { recursive: true });
  await sim.fechar();
});

test('com certificado e simulador: consulta de ponta a ponta, sem a senha em nenhuma saída', async () => {
  const r = await rodar(
    [],
    { NFSE_CERT_ARQUIVO: pfx, NFSE_CERT_SENHA: senha, NFSE_SIMULADOR_URL: sim.url, NFSE_SIMULADOR_CA: join(dir, 'ca.pem') },
    linhas([chamada(1, 'situacao'), chamada(2, 'consultar_dps', { idDps: '3'.repeat(42) }), chamada(3, 'parametros_municipais', { consulta: 'convenio', municipio: '3550308' })]),
  );
  assert.equal(r.codigo, 0, r.stderr);
  const porId = new Map(respostas(r).map((x) => [x.id, x]));
  assert.equal(porId.get(1)!.result!.structuredContent.ambiente, 'simulador');
  assert.equal(porId.get(1)!.result!.structuredContent.certificado.cnpj, '12.345.***/****-95');
  assert.deepEqual(porId.get(2)!.result!.structuredContent, { ambiente: 'simulador', existeNfse: false, idDps: '3'.repeat(42) });
  assert.equal(porId.get(3)!.result!.structuredContent.resultado.aderenteAmbienteNacional, 1);
  assert.match(r.stderr, /no ar: simulador, com certificado/);
  assert.ok(!r.stdout.includes(senha) && !r.stderr.includes(senha));
  assert.ok(sim.chamadas.some((c) => c.startsWith('GET /dps/')), sim.chamadas.join(' | '));
});
