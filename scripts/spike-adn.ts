// Exercita o cliente do ADN na PRODUÇÃO RESTRITA com o certificado do .env.local:
// distribuição por NSU, primeiro NSU do dia, eventos de uma NFS-e e parâmetros
// do município do prestador (NFSE_PREST_MUNICIPIO).
//
//   node scripts/spike-adn.ts
//
// Imprime só contagens, tipos e tempos: nada de chave, CNPJ ou XML.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { carregarCertificado } from '../packages/core/src/cert/index.ts';
import { criarClienteAdn } from '../packages/core/src/adn/index.ts';
import { ErroSefin } from '../packages/core/src/sefin/index.ts';
import { explicarErros } from '../packages/core/src/erros/index.ts';

const raiz = join(import.meta.dirname, '..');
const env: Record<string, string> = Object.fromEntries(
  readFileSync(join(raiz, '.env.local'), 'utf8')
    .split('\n')
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1]!, m[2]!.replace(/^(['"])(.*)\1$/, '$2')]),
);
const cert = await carregarCertificado({ arquivo: env.NFSE_CERT_ARQUIVO!, senha: env.NFSE_CERT_SENHA ?? '' });
const adn = criarClienteAdn({ certificado: cert, ambiente: 'producaoRestrita' });
const tempo = async <T>(nome: string, f: () => Promise<T>, resumo: (r: T) => unknown) => {
  const t = performance.now();
  const r = await f();
  console.log(`${nome}: ${Math.round(performance.now() - t)} ms`, JSON.stringify(resumo(r)));
  return r;
};
const tipos = (docs: { tipo: string; tipoEvento?: string }[]) => [...new Set(docs.map((d) => d.tipo + (d.tipoEvento ? `/${d.tipoEvento}` : '')))];

try {
  const lote = await tempo('distribuir(0)', () => adn.distribuir(0), (l) => ({ n: l.documentos.length, ultimoNsu: l.ultimoNsu, fim: l.fim, tipoConsulta: l.tipoConsulta, tipos: tipos(l.documentos) }));
  let n = 0;
  await tempo('documentos(0)', async () => { for await (const _ of adn.documentos(0)) n++; return n; }, (x) => ({ n: x }));
  await tempo(`distribuir(${lote.ultimoNsu})`, () => adn.distribuir(lote.ultimoNsu), (l) => ({ n: l.documentos.length, fim: l.fim }));
  await tempo('primeiroNsu(hoje)', () => adn.primeiroNsu(new Date()), (x) => x);
  const comEvento = lote.documentos.find((d) => d.tipo === 'EVENTO');
  if (comEvento) await tempo('eventosDaNfse', () => adn.eventosDaNfse(comEvento.chaveAcesso), tipos);
  const mun = env.NFSE_PREST_MUNICIPIO!;
  const hoje = new Date();
  await tempo('parametros.convenio', () => adn.parametros.convenio(mun), (x) => x);
  await tempo('parametros.aliquota(010101)', () => adn.parametros.aliquota(mun, '010101', hoje), (x) => x.map((a) => a.aliquota));
  await tempo('parametros.historicoAliquotas', () => adn.parametros.historicoAliquotas(mun, '010101'), (x) => x.length);
  await tempo('parametros.servicos', () => adn.parametros.servicos(mun, hoje), (x) => x.length);
  await tempo('parametros.retencoes', () => adn.parametros.retencoes(mun, hoje), (x) => x && Object.keys(x));
  await tempo('parametros.regimesEspeciais', () => adn.parametros.regimesEspeciais(mun, '010101', hoje), (x) => x);
} catch (e) {
  if (!(e instanceof ErroSefin)) throw e;
  console.error(`${e.operacao}: HTTP ${e.status}`);
  for (const m of await explicarErros(e)) console.error(`  ${m.codigo ?? '-'}: ${m.info?.mensagem ?? '(fora do catálogo)'}`);
  process.exitCode = 1;
} finally {
  adn.fechar();
}
