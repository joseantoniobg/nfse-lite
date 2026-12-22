import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/worker.js';

const env = {
  HOST_CANONICO: 'nfse.jabg.com.br',
  ASSETS: { fetch: async () => new Response('<h1>ok</h1>', { headers: { 'Content-Type': 'text/html' } }) },
};

for (const host of ['nfse.codinova.com.br', 'nfse.dojose.com.br']) {
  test(`${host} redireciona 301 para o canônico, com caminho e query`, async () => {
    const r = await worker.fetch(new Request(`https://${host}/referencia/montar/?x=1`), env);
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('Location'), 'https://nfse.jabg.com.br/referencia/montar/?x=1');
  });
}

test('host canônico entrega o asset com os cabeçalhos de segurança', async () => {
  const r = await worker.fetch(new Request('https://nfse.jabg.com.br/'), env);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '<h1>ok</h1>');
  assert.equal(r.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(r.headers.get('Content-Type'), 'text/html');
});
