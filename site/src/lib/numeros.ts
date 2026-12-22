/**
 * Números do hero, lidos no build do resultado mais recente do benchmark
 * (packages/bench/resultados), com a mesma conta do README: o nfse-lite contra
 * a mediana dos outros SDKs. Roda no build, a partir de site/.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Resultado {
  nome: string;
  instalado: { bytes: number; pacotes: number };
  acimaDoPisoMb?: number | null;
  cenarios: Record<string, Record<string, { mediana: number }> | undefined>;
}
interface Rodada { ambiente: { data: string; dataBrasilia: string }; resultados: Resultado[] }
export interface Numero { valor: string; rotulo: string; detalhe: string }

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const br = (v: number, casas = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const mb = (bytes: number) => bytes / 1048576;
const emissoes = (r: Resultado) => r.cenarios.emissoes?.emissoesPorSegundo?.mediana;
const partida = (r: Resultado) => r.cenarios.partida?.totalMs?.mediana;

export function numerosDoBenchmark(raiz = join(process.cwd(), '..')): { versao: string; numeros: Numero[]; data: string } {
  const versao = (JSON.parse(readFileSync(join(raiz, 'packages/core/package.json'), 'utf8')) as { version: string }).version;
  const dir = join(raiz, 'packages/bench/resultados');
  const ultima = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}-node\d+\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Rodada)
    .sort((a, b) => a.ambiente.data.localeCompare(b.ambiente.data))
    .at(-1);
  if (!ultima) throw new Error('nenhum resultado do benchmark');
  const sdks = ultima.resultados.filter((r) => r.instalado.pacotes > 0);
  const lite = sdks.find((r) => r.nome === 'nfse-lite');
  if (!lite) throw new Error('resultado sem o nfse-lite');
  const outros = sdks.filter((r) => r !== lite);
  const medianaDe = (f: (r: Resultado) => number | null | undefined) => mediana(outros.map(f).filter((v): v is number => typeof v === 'number'));
  const [ano, mes, dia] = ultima.ambiente.dataBrasilia.split('-');
  return {
    versao,
    data: `${dia}/${mes}/${ano}`,
    numeros: [
      { valor: `${br(mb(lite.instalado.bytes))} MB`, rotulo: 'instalado', detalhe: `${br(medianaDe((r) => mb(r.instalado.bytes)) / mb(lite.instalado.bytes), 0)}× menor que a mediana` },
      { valor: `${br(lite.acimaDoPisoMb!)} MB`, rotulo: 'de memória acima do piso do Node', detalhe: `contra ${br(medianaDe((r) => r.acimaDoPisoMb), 0)} MB da mediana` },
      { valor: `${br(emissoes(lite)! / medianaDe(emissoes))}×`, rotulo: 'mais emissões por segundo', detalhe: `${br(emissoes(lite)!, 0)} por segundo, contra ${br(medianaDe(emissoes), 0)} da mediana` },
      { valor: `${br(medianaDe(partida) / partida(lite)!)}×`, rotulo: 'partida mais rápida', detalhe: `${br(partida(lite)!)} ms até a 1ª DPS assinada, contra ${br(medianaDe(partida), 0)} ms` },
    ],
  };
}
