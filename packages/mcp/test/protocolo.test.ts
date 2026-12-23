import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { CODIGO, criarServidor, servir, VERSAO_ATUAL, VERSOES, type Ferramenta, type ServidorMcp } from '../src/protocolo.ts';

const K = 'io.modelcontextprotocol/';
const META = { [`${K}protocolVersion`]: VERSAO_ATUAL, [`${K}clientCapabilities`]: {}, [`${K}clientInfo`]: { name: 'teste', version: '0' } };
const leitura = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

interface Controle {
  servidor: ServidorMcp;
  logs: string[];
  /** Solta a ferramenta `lenta`. */
  soltar: () => void;
  chamadasLentas: number;
}

function montar(): Controle {
  const logs: string[] = [];
  let soltar = () => {};
  const c: Controle = { servidor: undefined as never, logs, soltar: () => soltar(), chamadasLentas: 0 };
  const ferramentas: Ferramenta[] = [
    {
      name: 'eco',
      title: 'Eco',
      description: 'Devolve o texto.',
      inputSchema: { type: 'object', properties: { texto: { type: 'string', maxLength: 10 } }, required: ['texto'], additionalProperties: false },
      annotations: leitura,
      executar: async (a) => (a.texto === 'falha' ? { erro: true, texto: 'não deu' } : { estruturado: { texto: a.texto } }),
    },
    {
      name: 'lenta',
      title: 'Lenta',
      description: 'Espera o teste soltar.',
      inputSchema: { type: 'object', additionalProperties: false },
      annotations: leitura,
      executar: () => {
        c.chamadasLentas++;
        return new Promise((resolve) => {
          soltar = () => resolve({ estruturado: { ok: true } });
        });
      },
    },
    {
      name: 'quebra',
      title: 'Quebra',
      description: 'Lança um erro inesperado.',
      inputSchema: { type: 'object' },
      annotations: leitura,
      executar: async () => {
        throw new Error('segredo interno');
      },
    },
  ];
  c.servidor = criarServidor({ info: { name: 'teste', title: 'Teste', version: '9.9.9' }, instrucoes: 'Use o eco.', ferramentas, log: (m) => logs.push(m) });
  return c;
}

type Resposta = { jsonrpc: string; id?: unknown; result?: Record<string, any>; error?: { code: number; message: string; data?: any } };

async function enviar(s: ServidorMcp, msg: unknown): Promise<Resposta | undefined> {
  const r = await s.receber(typeof msg === 'string' ? msg : JSON.stringify(msg));
  return r === undefined ? undefined : (JSON.parse(r) as Resposta);
}
const atual = (s: ServidorMcp, method: string, params: Record<string, unknown> = {}, id: unknown = 1) =>
  enviar(s, { jsonrpc: '2.0', id, method, params: { ...params, _meta: META } }) as Promise<Resposta>;
const antigo = (s: ServidorMcp, method: string, params?: Record<string, unknown>, id: unknown = 1) =>
  enviar(s, { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }) as Promise<Resposta>;

// ---------- versão atual (2026-07-28): sem estado ----------

test('server/discover descreve o servidor, com cache e identidade', async () => {
  const { servidor } = montar();
  const r = await atual(servidor, 'server/discover', {}, 'd-1');
  assert.equal(r.id, 'd-1');
  assert.deepEqual(r.result, {
    resultType: 'complete',
    supportedVersions: ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'],
    capabilities: { tools: {} },
    instructions: 'Use o eco.',
    ttlMs: 3_600_000,
    cacheScope: 'public',
    _meta: { [`${K}serverInfo`]: { name: 'teste', title: 'Teste', version: '9.9.9' } },
  });
});

test('tools/list sem initialize: ordem fixa, esquema e anotações', async () => {
  const { servidor } = montar();
  const r = await atual(servidor, 'tools/list');
  assert.equal(r.result!.resultType, 'complete');
  assert.equal(r.result!.ttlMs, 3_600_000);
  assert.equal(r.result!.cacheScope, 'public');
  assert.deepEqual(r.result!.tools.map((t: { name: string }) => t.name), ['eco', 'lenta', 'quebra']);
  assert.deepEqual(r.result!.tools[0], {
    name: 'eco',
    title: 'Eco',
    description: 'Devolve o texto.',
    inputSchema: { type: 'object', properties: { texto: { type: 'string', maxLength: 10 } }, required: ['texto'], additionalProperties: false },
    annotations: leitura,
  });
  assert.equal(r.result!.nextCursor, undefined);
  assert.equal((await atual(servidor, 'tools/list', { cursor: 'x' })).error!.code, CODIGO.parametrosInvalidos);
});

test('tools/call devolve o texto e o resultado estruturado', async () => {
  const { servidor } = montar();
  const r = await atual(servidor, 'tools/call', { name: 'eco', arguments: { texto: 'olá' } }, 7);
  assert.deepEqual(r, {
    jsonrpc: '2.0',
    id: 7,
    result: {
      resultType: 'complete',
      content: [{ type: 'text', text: '{"texto":"olá"}' }],
      structuredContent: { texto: 'olá' },
      _meta: { [`${K}serverInfo`]: { name: 'teste', title: 'Teste', version: '9.9.9' } },
    },
  });
});

test('erro da ferramenta e argumento inválido viram isError, para o modelo corrigir', async () => {
  const { servidor } = montar();
  const falha = await atual(servidor, 'tools/call', { name: 'eco', arguments: { texto: 'falha' } });
  assert.deepEqual(falha.result!.content, [{ type: 'text', text: 'não deu' }]);
  assert.equal(falha.result!.isError, true);
  assert.equal(falha.result!.structuredContent, undefined);
  const invalido = await atual(servidor, 'tools/call', { name: 'eco', arguments: { texto: 'x'.repeat(11), outro: 1 } });
  assert.equal(invalido.result!.isError, true);
  assert.equal(invalido.result!.content[0].text, 'Argumentos inválidos:\n- texto: no máximo 10 caractere(s)\n- outro: campo desconhecido');
  const semArgumentos = await atual(servidor, 'tools/call', { name: 'eco' });
  assert.equal(semArgumentos.result!.content[0].text, 'Argumentos inválidos:\n- texto: obrigatório');
});

test('erro inesperado da ferramenta não vaza para o cliente: vai para o log', async () => {
  const { servidor, logs } = montar();
  const r = await atual(servidor, 'tools/call', { name: 'quebra' });
  assert.equal(r.result!.isError, true);
  assert.ok(!JSON.stringify(r).includes('segredo interno'));
  assert.ok(logs.some((l) => l.includes('quebra') && l.includes('segredo interno')));
});

test('ferramenta desconhecida, nome ausente e arguments que não é objeto são erros de protocolo', async () => {
  const { servidor } = montar();
  const desconhecida = await atual(servidor, 'tools/call', { name: `nada${'x'.repeat(500)}` });
  assert.equal(desconhecida.error!.code, CODIGO.parametrosInvalidos);
  assert.ok(desconhecida.error!.message.startsWith('Ferramenta desconhecida: "nadaxxx'));
  assert.ok(desconhecida.error!.message.length < 130);
  assert.equal((await atual(servidor, 'tools/call', {})).error!.code, CODIGO.parametrosInvalidos);
  assert.equal((await atual(servidor, 'tools/call', { name: 'eco', arguments: [] })).error!.code, CODIGO.parametrosInvalidos);
  assert.equal((await atual(servidor, 'tools/call', { name: '__proto__' })).error!.code, CODIGO.parametrosInvalidos);
});

test('versão que o servidor não fala: erro -32022 com as versões aceitas', async () => {
  const { servidor } = montar();
  const r = await enviar(servidor, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { ...META, [`${K}protocolVersion`]: '2099-01-01' } } });
  assert.deepEqual(r!.error, { code: -32022, message: 'Versão do protocolo não suportada', data: { supported: [...VERSOES], requested: '2099-01-01' } });
  const naoTexto = await enviar(servidor, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { ...META, [`${K}protocolVersion`]: 20260728 } } });
  assert.equal(naoTexto!.error!.code, CODIGO.parametrosInvalidos);
});

test('requisição atual sem clientCapabilities é malformada (-32602)', async () => {
  const { servidor } = montar();
  const r = await enviar(servidor, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { [`${K}protocolVersion`]: VERSAO_ATUAL } } });
  assert.equal(r!.error!.code, CODIGO.parametrosInvalidos);
  assert.match(r!.error!.message, /clientCapabilities/);
});

test('método desconhecido e ping (que saiu do protocolo atual): -32601', async () => {
  const { servidor } = montar();
  assert.equal((await atual(servidor, 'resources/list')).error!.code, CODIGO.metodoDesconhecido);
  assert.equal((await atual(servidor, 'ping')).error!.code, CODIGO.metodoDesconhecido);
});

test('sem a versão e sem initialize, a requisição é recusada com o que o servidor aceita', async () => {
  const { servidor } = montar();
  for (const metodo of ['tools/list', 'tools/call', 'server/discover']) {
    const r = await antigo(servidor, metodo);
    assert.equal(r.error!.code, CODIGO.parametrosInvalidos, metodo);
    assert.match(r.error!.message, /2026-07-28.*initialize.*2025-11-25/);
    assert.deepEqual(r.error!.data, { supported: [...VERSOES] });
  }
});

// ---------- versões com initialize ----------

test('initialize negocia a versão pedida, ou a mais nova das anteriores', async () => {
  for (const [pedida, esperada] of [
    ['2025-11-25', '2025-11-25'],
    ['2025-06-18', '2025-06-18'],
    ['2024-11-05', '2024-11-05'],
    ['2023-01-01', '2025-11-25'],
    ['2026-07-28', '2025-11-25'],
  ]) {
    const { servidor } = montar();
    const r = await antigo(servidor, 'initialize', { protocolVersion: pedida, capabilities: {}, clientInfo: { name: 'c', version: '1' } });
    assert.deepEqual(r.result, {
      protocolVersion: esperada,
      capabilities: { tools: {} },
      serverInfo: { name: 'teste', title: 'Teste', version: '9.9.9' },
      instructions: 'Use o eco.',
    });
  }
  const { servidor } = montar();
  assert.equal((await antigo(servidor, 'initialize', {})).error!.code, CODIGO.parametrosInvalidos);
});

test('depois do initialize: tools/list e tools/call no formato antigo, ping e notificações', async () => {
  const { servidor } = montar();
  assert.deepEqual((await antigo(servidor, 'ping')).result, {}, 'ping vale antes do initialize');
  await antigo(servidor, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } });
  assert.equal(await enviar(servidor, { jsonrpc: '2.0', method: 'notifications/initialized' }), undefined);
  const lista = await antigo(servidor, 'tools/list', undefined, 2);
  assert.deepEqual(Object.keys(lista.result!), ['tools']);
  assert.equal(lista.result!.tools.length, 3);
  const chamada = await antigo(servidor, 'tools/call', { name: 'eco', arguments: { texto: 'oi' } }, 3);
  assert.deepEqual(chamada.result, { content: [{ type: 'text', text: '{"texto":"oi"}' }], structuredContent: { texto: 'oi' } });
  assert.deepEqual((await antigo(servidor, 'ping', undefined, 4)).result, {});
  assert.equal((await antigo(servidor, 'resources/list', undefined, 5)).error!.code, CODIGO.metodoDesconhecido);
  // No mesmo processo, um cliente atual continua sendo atendido sem estado.
  assert.equal((await atual(servidor, 'tools/list', {}, 6)).result!.resultType, 'complete');
});

// ---------- JSON-RPC ----------

test('JSON inválido, mensagem fora do JSON-RPC e id inválido', async () => {
  const { servidor } = montar();
  assert.deepEqual(await enviar(servidor, '{não é json'), { jsonrpc: '2.0', error: { code: -32700, message: 'JSON inválido' } });
  for (const msg of ['1', '"x"', 'null', '{"id":1,"method":"ping"}', '{"jsonrpc":"1.0","id":1,"method":"ping"}']) {
    assert.equal((await enviar(servidor, msg))!.error!.code, CODIGO.requisicaoInvalida, msg);
  }
  for (const id of [null, {}, [1], true]) {
    const r = await enviar(servidor, { jsonrpc: '2.0', id, method: 'ping' });
    assert.equal(r!.error!.code, CODIGO.requisicaoInvalida);
    assert.ok(!('id' in r!));
  }
  assert.equal((await enviar(servidor, { jsonrpc: '2.0', id: 1 }))!.error!.code, CODIGO.requisicaoInvalida);
  assert.equal((await enviar(servidor, { jsonrpc: '2.0', id: 1, method: 'ping', params: [1] }))!.error!.code, CODIGO.parametrosInvalidos);
});

test('notificações e respostas soltas não recebem resposta', async () => {
  const { servidor } = montar();
  assert.equal(await enviar(servidor, { jsonrpc: '2.0', method: 'notifications/qualquer', params: { x: 1 } }), undefined);
  assert.equal(await enviar(servidor, { jsonrpc: '2.0', method: 'tools/list', params: { _meta: META } }), undefined);
  assert.equal(await enviar(servidor, { jsonrpc: '2.0', id: 3, result: {} }), undefined);
  assert.equal(await enviar(servidor, { jsonrpc: '2.0', id: 3, error: { code: 1, message: 'x' } }), undefined);
});

test('id de texto e de número são requisições diferentes; id repetido em andamento é recusado', async () => {
  const c = montar();
  const p1 = atual(c.servidor, 'tools/call', { name: 'lenta' }, 1);
  await new Promise((r) => setImmediate(r));
  const repetido = await atual(c.servidor, 'tools/call', { name: 'eco', arguments: { texto: 'a' } }, 1);
  assert.equal(repetido.error!.code, CODIGO.requisicaoInvalida);
  const outro = await atual(c.servidor, 'tools/call', { name: 'eco', arguments: { texto: 'a' } }, '1');
  assert.equal(outro.id, '1');
  assert.ok(outro.result);
  c.soltar();
  assert.deepEqual((await p1).result!.structuredContent, { ok: true });
  // Terminada, o id volta a valer.
  assert.ok((await atual(c.servidor, 'tools/call', { name: 'eco', arguments: { texto: 'a' } }, 1)).result);
});

test('requisição cancelada não recebe mais nenhuma mensagem', async () => {
  const c = montar();
  const p = atual(c.servidor, 'tools/call', { name: 'lenta' }, 'abc');
  await new Promise((r) => setImmediate(r));
  assert.equal(await enviar(c.servidor, { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 'abc', reason: 'usuário desistiu' } }), undefined);
  // Cancelar um id que não existe não faz nada.
  assert.equal(await enviar(c.servidor, { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 999 } }), undefined);
  c.soltar();
  assert.equal(await p, undefined);
});

test('acima do limite de requisições em andamento, recusa em vez de acumular', async () => {
  const c = montar();
  const pendentes = Array.from({ length: 64 }, (_, i) => atual(c.servidor, 'tools/call', { name: 'lenta' }, i));
  await new Promise((r) => setImmediate(r));
  const r = await atual(c.servidor, 'tools/list', {}, 'a-mais');
  assert.equal(r.error!.code, CODIGO.erroInterno);
  assert.match(r.error!.message, /ocupado/);
  for (let i = 0; i < 64; i++) await enviar(c.servidor, { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: i } });
  // Só a última promessa guardada pelo teste é solta; as demais ficam sem resposta de propósito.
  c.soltar();
  assert.equal(await pendentes[63], undefined);
});

test('lote (2025-03-26): uma resposta por requisição, nada para notificações', async () => {
  const { servidor } = montar();
  const r = (await enviar(servidor, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'c', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'ping' },
  ])) as unknown as Resposta[];
  assert.deepEqual(r.map((x) => x.id), [1, 2]);
  assert.equal(r[0]!.result!.protocolVersion, '2025-03-26');
  assert.equal(await enviar(servidor, [{ jsonrpc: '2.0', method: 'notifications/initialized' }]), undefined);
  assert.equal((await enviar(servidor, []))!.error!.code, CODIGO.requisicaoInvalida);
  assert.equal((await enviar(servidor, Array.from({ length: 33 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }))))!.error!.code, CODIGO.requisicaoInvalida);
});

test('ferramentas com nome repetido são recusadas na criação', () => {
  const f: Ferramenta = { name: 'a', title: 'A', description: '', inputSchema: { type: 'object' }, annotations: leitura, executar: async () => ({}) };
  assert.throws(() => criarServidor({ info: { name: 't', title: 'T', version: '1' }, instrucoes: '', ferramentas: [f, f] }), /repetido/);
});

// ---------- stdio ----------

/** Liga o servidor a dois fluxos e devolve as linhas que ele escreveu depois de a entrada fechar. */
async function porStdio(escrever: (entrada: PassThrough) => void | Promise<void>, limiteDaLinha?: number): Promise<Resposta[]> {
  const { servidor } = montar();
  const entrada = new PassThrough();
  const saida = new PassThrough();
  const pedacos: Buffer[] = [];
  saida.on('data', (d: Buffer) => pedacos.push(d));
  const fim = servir(servidor, entrada, saida, limiteDaLinha === undefined ? {} : { limiteDaLinha });
  await escrever(entrada);
  entrada.end();
  await fim;
  const texto = Buffer.concat(pedacos).toString('utf8');
  assert.ok(texto === '' || texto.endsWith('\n'));
  return texto
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Resposta);
}
const linha = (id: unknown, method: string, params: Record<string, unknown> = {}) => `${JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: META } })}\n`;

test('stdio: uma mensagem por linha, com \\r\\n, linhas vazias e última linha sem quebra', async () => {
  const r = await porStdio((e) => {
    e.write(linha(1, 'tools/list').replace('\n', '\r\n'));
    e.write('\n   \n');
    e.write(linha(2, 'tools/call', { name: 'eco', arguments: { texto: 'a' } }).trimEnd());
  });
  assert.deepEqual(r.map((x) => x.id).sort(), [1, 2]);
});

test('stdio: mensagem e caractere UTF-8 partidos entre blocos', async () => {
  const bytes = Buffer.from(linha(1, 'tools/call', { name: 'eco', arguments: { texto: 'ação €' } }), 'utf8');
  const r = await porStdio(async (e) => {
    for (const b of bytes) {
      e.write(Buffer.from([b]));
    }
  });
  assert.deepEqual(r[0]!.result!.structuredContent, { texto: 'ação €' });
});

test('stdio: quebra de linha dentro de texto sai escapada, nunca crua', async () => {
  const r = await porStdio((e) => {
    e.write(linha(1, 'tools/call', { name: 'eco', arguments: { texto: 'a\nb\u2028c' } }));
  });
  assert.equal(r.length, 1);
  assert.deepEqual(r[0]!.result!.structuredContent, { texto: 'a\nb\u2028c' });
});

test('stdio: linha maior que o limite é descartada com erro e a seguinte é atendida', async () => {
  const r = await porStdio((e) => {
    e.write(`{"jsonrpc":"2.0","id":1,"method":"x","lixo":"${'a'.repeat(5000)}`);
    e.write(`${'b'.repeat(5000)}"}\n`);
    e.write(linha(2, 'tools/list'));
    e.write(`${'c'.repeat(3000)}\n${linha(3, 'tools/list')}`);
  }, 2048);
  // Os erros de tamanho saem na hora; as respostas, quando ficam prontas.
  assert.deepEqual(r.map((x) => x.id ?? x.error!.code).sort(), [-32600, -32600, 2, 3]);
  assert.match(r.find((x) => x.error)!.error!.message, /limite de 2048/);
});

test('stdio: espera as requisições em andamento quando a entrada fecha', async () => {
  const c = montar();
  const entrada = new PassThrough();
  const saida = new PassThrough();
  const pedacos: Buffer[] = [];
  saida.on('data', (d: Buffer) => pedacos.push(d));
  let terminou = false;
  const fim = servir(c.servidor, entrada, saida).then(() => {
    terminou = true;
  });
  entrada.end(linha(1, 'tools/call', { name: 'lenta' }));
  while (!c.chamadasLentas) await new Promise((r) => setImmediate(r));
  assert.equal(terminou, false);
  c.soltar();
  await fim;
  assert.equal(JSON.parse(Buffer.concat(pedacos).toString()).id, 1);
});

test('stdio: se a saída fecha, o servidor encerra sem lançar', async () => {
  const c = montar();
  const entrada = new PassThrough();
  const saida = new PassThrough();
  const logs: string[] = [];
  const fim = servir(c.servidor, entrada, saida, { log: (m) => logs.push(m) });
  saida.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
  await fim;
  entrada.write(linha(1, 'tools/list'));
  await new Promise((r) => setImmediate(r));
  assert.ok(logs.some((l) => l.includes('EPIPE')));
});

test('stdio: se o cliente não lê as respostas, o servidor para de ler pedidos até a saída esvaziar', async () => {
  const c = montar();
  const entrada = new PassThrough();
  const saida = new PassThrough({ highWaterMark: 64 });
  const fim = servir(c.servidor, entrada, saida);
  const pausa = () => new Promise((r) => setTimeout(r, 20));
  entrada.write(linha(1, 'tools/list'));
  await pausa();
  assert.equal(entrada.isPaused(), true, 'entrada represada enquanto a saída está cheia');
  // Pedidos que chegam agora ficam na fila do sistema, sem ser atendidos.
  entrada.write(linha(2, 'tools/call', { name: 'lenta' }));
  entrada.end(linha(3, 'tools/list'));
  await pausa();
  assert.equal(c.chamadasLentas, 0);
  // O cliente volta a ler: o servidor retoma e responde tudo.
  const pedacos: Buffer[] = [];
  saida.on('data', (d: Buffer) => pedacos.push(d));
  while (!c.chamadasLentas) await pausa();
  c.soltar();
  await fim;
  saida.end();
  await new Promise((r) => saida.on('end', r));
  const ids = Buffer.concat(pedacos).toString().split('\n').filter(Boolean).map((l) => (JSON.parse(l) as Resposta).id);
  assert.deepEqual(ids.sort(), [1, 2, 3]);
});
