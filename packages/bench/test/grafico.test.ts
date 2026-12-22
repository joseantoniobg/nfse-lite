import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gerar, maisRecente } from '../src/grafico.ts';

const arquivo = JSON.parse(readFileSync(maisRecente(), 'utf8'));

test('o gráfico traz os SDKs medidos, o nfse-lite primeiro e sem a referência node:https', () => {
  const svg = gerar(arquivo);
  const nomes = [...svg.matchAll(/text-anchor="end">([^<]+)</g)].map((m) => m[1]);
  const sdks = arquivo.resultados.filter((r: { instalado: { pacotes: number } }) => r.instalado.pacotes > 0).length;
  assert.equal(nomes.length, sdks * 6, 'um rótulo por SDK em cada um dos 6 painéis');
  assert.equal(nomes[0], 'nfse-lite');
  assert.doesNotMatch(svg, /referência/);
  // Os números do texto alternativo são os mesmos das barras.
  assert.match(svg, /<desc id="desc">Pacotes instalados: nfse-lite 1 pacote;/);
  assert.match(svg, /Tamanho instalado: nfse-lite 0,5 MB;/);
});

test('o gráfico é determinístico e escapa os nomes', () => {
  assert.equal(gerar(arquivo), gerar(arquivo));
  const copia = structuredClone(arquivo);
  copia.resultados.find((r: { nome: string }) => r.nome === 'nfse-js').nome = 'a<b&"c';
  const svg = gerar(copia);
  assert.match(svg, /a&lt;b&amp;&quot;c/);
  assert.doesNotMatch(svg, /a<b/);
});

test('sem o nfse-lite no resultado, não gera', () => {
  const copia = structuredClone(arquivo);
  copia.resultados = copia.resultados.filter((r: { nome: string }) => r.nome !== 'nfse-lite');
  assert.throws(() => gerar(copia), /sem o nfse-lite/);
});
