import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validar, type Esquema } from '../src/esquema.ts';

const esquema: Esquema = {
  type: 'object',
  properties: {
    chave: { type: 'string', pattern: '^[0-9]{3}$', maxLength: 3 },
    regime: { type: 'string', enum: ['1', '2'] },
    limite: { type: 'integer', minimum: 1, maximum: 50 },
    valor: { type: ['string', 'number'] },
    codigos: { type: 'array', items: { type: 'string', minLength: 2 }, minItems: 1, maxItems: 2 },
    endereco: { type: 'object', properties: { cep: { type: 'string' } }, required: ['cep'], additionalProperties: false },
    livre: { type: 'object' },
    ligado: { type: 'boolean' },
  },
  required: ['chave'],
  additionalProperties: false,
};

test('aceita o que está no esquema', () => {
  assert.deepEqual(validar(esquema, { chave: '123', regime: '2', limite: 50, valor: 10.5, codigos: ['ab'], endereco: { cep: '1' }, livre: { qualquer: [1] }, ligado: false }), []);
  assert.deepEqual(validar(esquema, { chave: '123', valor: '10.50' }), []);
});

test('aponta cada erro com o caminho do campo', () => {
  assert.deepEqual(validar(esquema, {}), ['chave: obrigatório']);
  assert.deepEqual(validar(esquema, { chave: 123 }), ['chave: deve ser texto']);
  assert.deepEqual(validar(esquema, { chave: '12a' }), ['chave: fora do formato esperado (^[0-9]{3}$)']);
  assert.deepEqual(validar(esquema, { chave: '1234' }), ['chave: no máximo 3 caractere(s)']);
  assert.deepEqual(validar(esquema, { chave: '123', regime: '3' }), ['regime: deve ser um de "1", "2"']);
  assert.deepEqual(validar(esquema, { chave: '123', limite: 0 }), ['limite: no mínimo 1']);
  assert.deepEqual(validar(esquema, { chave: '123', limite: 51 }), ['limite: no máximo 50']);
  assert.deepEqual(validar(esquema, { chave: '123', limite: 1.5 }), ['limite: deve ser número inteiro']);
  assert.deepEqual(validar(esquema, { chave: '123', valor: true }), ['valor: deve ser texto ou número']);
  assert.deepEqual(validar(esquema, { chave: '123', codigos: [] }), ['codigos: no mínimo 1 item(ns)']);
  assert.deepEqual(validar(esquema, { chave: '123', codigos: ['ab', 'cd', 'ef'] }), ['codigos: no máximo 2 item(ns)']);
  assert.deepEqual(validar(esquema, { chave: '123', codigos: ['ab', 'c'] }), ['codigos[1]: no mínimo 2 caractere(s)']);
  assert.deepEqual(validar(esquema, { chave: '123', endereco: {} }), ['endereco.cep: obrigatório']);
  assert.deepEqual(validar(esquema, { chave: '123', endereco: { cep: '1', rua: 'x' } }), ['endereco.rua: campo desconhecido']);
  assert.deepEqual(validar(esquema, { chave: '123', ligado: 'sim' }), ['ligado: deve ser true ou false']);
  assert.deepEqual(validar(esquema, { chave: '123', livre: [] }), ['livre: deve ser objeto']);
});

test('raiz de outro tipo, null e NaN não passam', () => {
  assert.deepEqual(validar(esquema, null), ['argumentos: deve ser objeto']);
  assert.deepEqual(validar(esquema, []), ['argumentos: deve ser objeto']);
  assert.deepEqual(validar(esquema, { chave: null }), ['chave: deve ser texto']);
  assert.deepEqual(validar({ type: 'number' }, Number.NaN), ['argumentos: deve ser número']);
  assert.deepEqual(validar({ type: 'integer' }, 2 ** 60), ['argumentos: deve ser número inteiro']);
});

test('campo desconhecido: sugere o nome parecido e não repete nome longo nem caractere de controle', () => {
  assert.deepEqual(validar(esquema, { chave: '123', Regime: '1' }), ['Regime: campo desconhecido (você quis dizer "regime"?)']);
  assert.deepEqual(validar(esquema, { chave: '123', codigo: ['ab'] }), ['codigo: campo desconhecido (você quis dizer "codigos"?)']);
  const [m] = validar(esquema, { chave: '123', ['x\n'.repeat(500)]: 1 });
  assert.ok(m!.length < 200, m);
  assert.ok(!m!.includes('\n'));
});

test('__proto__ como chave não altera nada e é campo desconhecido', () => {
  const v = JSON.parse('{"chave":"123","__proto__":{"regime":"9"}}');
  assert.deepEqual(validar(esquema, v), ['__proto__: campo desconhecido']);
  assert.equal(({} as Record<string, unknown>).regime, undefined);
});

test('para de acumular erros num objeto enorme', () => {
  const muitos = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`c${i}`, 1]));
  assert.equal(validar(esquema, muitos).length, 20);
});
