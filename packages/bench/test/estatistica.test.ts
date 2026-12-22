import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediana, percentil, resumir } from '../src/estatistica.ts';

test('mediana e percentis por interpolação linear', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.ok(Math.abs(percentil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95) - 9.55) < 1e-9);
  assert.ok(Number.isNaN(mediana([])));
  assert.deepEqual(resumir([5, 1, 3]), { mediana: 3, p95: 4.8, min: 1, max: 5, n: 3 });
});
