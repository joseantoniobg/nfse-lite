/**
 * Gráfico do benchmark: SVG estático gerado do resultado mais recente em
 * resultados/, para o README e o site. Seis painéis de barras horizontais,
 * com a mesma ordem de SDKs em todos, escala linear a partir do zero e o valor
 * escrito ao lado de cada barra (num SVG estático, os rótulos fazem o papel da
 * tabela). O nfse-lite vai em violeta (o do site) e em negrito; os demais em
 * cinza, como contexto. Claro e
 * escuro pelo prefers-color-scheme, com fundo próprio: a página (README, site)
 * pode estar num tema diferente do sistema, e o texto não pode sumir.
 *
 *   node src/grafico.ts             # grava resultados/grafico.svg
 *   node src/grafico.ts --conferir  # falha se o SVG não bate com o resultado
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

interface Metrica { mediana: number }
interface Resultado {
  nome: string;
  versao: string;
  instalado: { bytes: number; pacotes: number };
  cenarios: {
    partida?: { totalMs: Metrica };
    vazao?: { opsPorSegundo: Metrica };
    emissoes?: { emissoesPorSegundo: Metrica };
  };
  acimaDoPisoMb?: number | null;
}
export interface Arquivo { ambiente: { data: string; dataBrasilia: string; node: string; plataforma: string; cpu: string; rodadas: number; n: number }; resultados: Resultado[] }

const aqui = join(import.meta.dirname, '..');
const dir = join(aqui, 'resultados');
const saida = join(dir, 'grafico.svg');

/** O resultado da rodada mais recente, pelo instante gravado em `ambiente.data` (o nome só tem o dia e a versão do Node). */
export function maisRecente(): string {
  const json = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}-node\d+\.json$/.test(f))
    .map((f) => ({ f, data: (JSON.parse(readFileSync(join(dir, f), 'utf8')) as Arquivo).ambiente.data }))
    .sort((a, b) => a.data.localeCompare(b.data));
  if (!json.length) throw new Error('nenhum resultado em packages/bench/resultados');
  return join(dir, json.at(-1)!.f);
}

const numero = (v: number, casas: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface Painel { titulo: string; nota: string; valor: (r: Resultado) => number | undefined; formato: (v: number) => string }
const PAINEIS: Painel[] = [
  { titulo: 'Pacotes instalados', nota: 'o SDK e a árvore de dependências, menor é melhor', valor: (r) => r.instalado.pacotes, formato: (v) => `${numero(v, 0)} ${v === 1 ? 'pacote' : 'pacotes'}` },
  { titulo: 'Tamanho instalado', nota: 'MB, menor é melhor', valor: (r) => r.instalado.bytes / 1048576, formato: (v) => `${numero(v, 1)} MB` },
  { titulo: 'Memória acima do piso do Node', nota: 'MB em 1.000 emissões, menor é melhor', valor: (r) => r.acimaDoPisoMb ?? undefined, formato: (v) => `${numero(v, 1)} MB` },
  { titulo: 'Partida', nota: 'ms até a 1ª DPS assinada, menor é melhor', valor: (r) => r.cenarios.partida?.totalMs.mediana, formato: (v) => `${numero(v, 1)} ms` },
  { titulo: 'DPS por segundo', nota: 'monta, valida, assina e compacta, maior é melhor', valor: (r) => r.cenarios.vazao?.opsPorSegundo.mediana, formato: (v) => numero(v, 0) },
  { titulo: 'Emissões por segundo', nota: 'contra o simulador, maior é melhor', valor: (r) => r.cenarios.emissoes?.emissoesPorSegundo.mediana, formato: (v) => numero(v, 0) },
];

export function gerar(arquivo: Arquivo): string {
  // Só SDKs (a referência node:https não é um), nfse-lite primeiro, os demais pelo tamanho instalado.
  const sdks = arquivo.resultados
    .filter((r) => r.instalado.pacotes > 0)
    .sort((a, b) => (a.nome === 'nfse-lite' ? -1 : b.nome === 'nfse-lite' ? 1 : a.instalado.bytes - b.instalado.bytes));
  if (sdks[0]?.nome !== 'nfse-lite') throw new Error('resultado sem o nfse-lite');

  const L = 960, margem = 24, colunas = 2, gapX = 48;
  const larguraPainel = (L - 2 * margem - gapX) / colunas;
  const rotulo = 150, folgaValor = 64, linha = 26, barra = 12;
  const topoPainel = 52, alturaPainel = topoPainel + sdks.length * linha + 8;
  const topo = 64, gapY = 28;
  const linhas = Math.ceil(PAINEIS.length / colunas);
  const A = topo + linhas * alturaPainel + (linhas - 1) * gapY + 44;

  const partes: string[] = [];
  PAINEIS.forEach((p, i) => {
    const x0 = margem + (i % colunas) * (larguraPainel + gapX);
    const y0 = topo + Math.floor(i / colunas) * (alturaPainel + gapY);
    const xBase = x0 + rotulo;
    const comprimento = larguraPainel - rotulo - folgaValor;
    const valores = sdks.map(p.valor);
    const max = Math.max(...valores.filter((v): v is number => v !== undefined));
    partes.push(`<text class="t1 titulo" x="${x0}" y="${y0 + 18}">${escapar(p.titulo)}</text>`);
    partes.push(`<text class="t2" x="${x0}" y="${y0 + 36}">${escapar(p.nota)}</text>`);
    sdks.forEach((r, j) => {
      const y = y0 + topoPainel + j * linha;
      const meio = y + barra / 2;
      const destaque = r.nome === 'nfse-lite';
      partes.push(`<text class="${destaque ? 't1 forte' : 't2'}" x="${xBase - 10}" y="${meio + 4}" text-anchor="end">${escapar(r.nome)}</text>`);
      const v = valores[j];
      if (v === undefined) {
        partes.push(`<text class="t2" x="${xBase + 4}" y="${meio + 4}">não medido (veja a tabela)</text>`);
        return;
      }
      // Barra com a ponta de dado arredondada (4 px) e a base reta no eixo; no mínimo 2 px para não sumir.
      const w = Math.max(2, (v / max) * comprimento);
      const raio = Math.min(4, w / 2);
      partes.push(
        `<path class="${destaque ? 'b1' : 'b0'}" d="M${xBase},${y}h${(w - raio).toFixed(1)}a${raio},${raio} 0 0 1 ${raio},${raio}v${barra - 2 * raio}a${raio},${raio} 0 0 1 -${raio},${raio}h-${(w - raio).toFixed(1)}z"/>`,
      );
      partes.push(`<text class="${destaque ? 't1 forte' : 't2'}" x="${(xBase + w + 6).toFixed(1)}" y="${meio + 4}">${escapar(p.formato(v))}</text>`);
    });
    partes.push(`<line class="eixo" x1="${xBase}" x2="${xBase}" y1="${y0 + topoPainel - 6}" y2="${y0 + topoPainel + sdks.length * linha - linha + barra + 6}"/>`);
  });

  const a = arquivo.ambiente;
  const [ano, mes, dia] = a.dataBrasilia.split('-');
  const rodape = `Medianas de ${a.rodadas} rodadas, ${a.n.toLocaleString('pt-BR')} emissões, Node ${a.node.replace(/^v/, '')}, ${a.plataforma}, ${a.cpu}, ${dia}/${mes}/${ano}. Método e números completos em packages/bench.`;
  const versoes = sdks.map((r) => `${r.nome} ${r.versao}`).join(', ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L} ${A}" width="${L}" height="${A}" role="img" aria-labelledby="titulo desc">
<title id="titulo">Benchmark do nfse-lite contra os SDKs de NFS-e Nacional para Node</title>
<desc id="desc">${escapar(
    PAINEIS.map((p) => `${p.titulo}: ${sdks.map((r) => { const v = p.valor(r); return `${r.nome} ${v === undefined ? 'sem medida' : p.formato(v)}`; }).join('; ')}`).join('. '),
  )}. Versões: ${escapar(versoes)}.</desc>
<style>
text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;font-variant-numeric:tabular-nums}
.titulo{font-size:15px;font-weight:600}.forte{font-weight:600}.cab{font-size:18px;font-weight:600}
.fundo{fill:#ffffff;stroke:rgba(11,11,11,0.10)}.t1{fill:#191919}.t2{fill:#666666}.b1{fill:#7c3aed}.b0{fill:#858585}.eixo{stroke:#c2c2c2;stroke-width:1}
@media (prefers-color-scheme:dark){.fundo{fill:#0f0f17;stroke:rgba(255,255,255,0.10)}.t1{fill:#ecedf5}.t2{fill:#9a9cb5}.b1{fill:#8b5cf6}.b0{fill:#5f5f6e}.eixo{stroke:#3a3a4a}}
</style>
<rect class="fundo" x="0.5" y="0.5" width="${L - 1}" height="${A - 1}" rx="8"/>
<text class="t1 cab" x="${margem}" y="32">nfse-lite contra os SDKs de NFS-e Nacional para Node</text>
${partes.join('\n')}
<text class="t2" x="${margem}" y="${A - 16}">${escapar(rodape)}</text>
</svg>
`;
}

// Execução direta (sem import.meta.main, que falta nas primeiras versões do Node 22).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { conferir: { type: 'boolean', default: false } } });
  const svg = gerar(JSON.parse(readFileSync(maisRecente(), 'utf8')) as Arquivo);
  if (values.conferir) {
    if (!existsSync(saida) || readFileSync(saida, 'utf8') !== svg) {
      console.error('grafico: packages/bench/resultados/grafico.svg está desatualizado. Rode: node packages/bench/src/grafico.ts');
      process.exit(1);
    }
    console.log('grafico: em dia com o resultado mais recente');
  } else {
    writeFileSync(saida, svg);
    console.log(`grafico: ${saida}`);
  }
}
