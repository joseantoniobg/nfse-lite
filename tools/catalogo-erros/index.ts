/**
 * Gera o catálogo de erros da SEFIN a partir das planilhas oficiais dos anexos
 * (spec/anexos/*.xlsx): código, mensagem (por versão, quando muda), regra,
 * campos e documento. Saída em packages/core/src/erros/generated/.
 *
 *   node tools/catalogo-erros/index.ts            gera
 *   node tools/catalogo-erros/index.ts --conferir  só confere se o gerado está em dia
 *
 * Os dados vão comprimidos (Brotli, base64): 283 KB viram ~39 KB instalados.
 * Como os bytes do Brotli podem mudar entre versões do Node, a conferência
 * compara o conteúdo descompactado.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { lerXlsx, type Planilha } from '../xlsx.ts';
import { OBSERVADOS } from './observados.ts';
import { resolverCaminho } from './caminhos.ts';
import { schema as v101 } from '../../packages/core/src/schema/generated/v1_01.schema.ts';
import { schema as v102 } from '../../packages/core/src/schema/generated/v1_02.schema.ts';

const raiz = join(import.meta.dirname, '..', '..');
const anexos = join(raiz, 'spec', 'anexos');
const saida = join(raiz, 'packages', 'core', 'src', 'erros', 'generated');

type Versao = '1.01' | '1.02';
type Documento = 'recepcao' | 'dps' | 'evento' | 'distribuicao';

const FONTES: { versao: Versao; arquivo: string }[] = [
  { versao: '1.01', arquivo: 'anexo-i-sefin-adn-dps-nfse-snnfse-v1.01-20260209.xlsx' },
  { versao: '1.01', arquivo: 'anexo-ii-sefin-adn-pedregevt-evt-snnfse-v1.01-20260122.xlsx' },
  { versao: '1.02', arquivo: 'anexo-i-sefin-adn-dps-nfse-snnfse-v1-02-20261210.xlsx' },
  { versao: '1.02', arquivo: 'anexo-ii-sefin-adn-pedregevt-evt-snnfse-v1.02-20261208.xlsx' },
];

interface Ocorrencia {
  versao: Versao;
  documento: Documento;
  mensagem: string;
  regra: string;
  campo?: string;
}

const limpar = (s: string) => s.replace(/\s+/g, ' ').trim();
const vazio = (s: string | undefined) => !s || s === '-';

/** "NFSe/infNFSe/DPS/infDPS/toma/" + "CNPJ" -> "infDPS.toma.CNPJ" (mesmo formato do validador). */
function caminhoCampo(caminho: string, campo: string): string | undefined {
  const nome = /^[A-Za-z][A-Za-z0-9_]*$/.exec(limpar(campo))?.[0];
  if (!nome) return undefined;
  const partes = limpar(caminho).split('/').filter(Boolean);
  // Começa no elemento assinado (infDPS, infPedReg); senão na raiz assinada (DPS,
  // pedRegEvento: é onde fica a Signature); senão no último "inf*".
  let i = partes.findIndex((p) => p === 'infDPS' || p === 'infPedReg');
  if (i < 0) i = partes.findIndex((p) => p === 'DPS' || p === 'pedRegEvento');
  if (i < 0) i = partes.findLastIndex((p) => /^inf[A-Z]/.test(p));
  const base = i >= 0 ? partes.slice(i) : partes.slice(-1);
  const final = nome === 'id' ? 'Id' : nome;
  return [...base, final].join('.');
}

function ocorrencias(p: Planilha, versao: Versao): Ocorrencia[] {
  if (!/^RN/.test(p.nome) || /EVENTOSxEVENTOS/i.test(p.nome)) return [];
  const documento: Documento = /RECEP/i.test(p.nome) ? 'recepcao' : /EVENTO/i.test(p.nome) ? 'evento' : 'dps';
  const iCab = p.linhas.findIndex((l) => l.some((c) => /^CÓD\.? ?ERRO$/i.test(limpar(c))));
  if (iCab < 0) throw new Error(`${p.nome}: cabeçalho "CÓD. ERRO" não encontrado`);
  const cab = p.linhas[iCab]!.map(limpar);
  const col = (re: RegExp) => cab.findIndex((c) => re.test(c));
  const cCod = col(/^CÓD\.? ?ERRO$/i);
  const cMsg = col(/^MSG\.? ?ERRO$/i);
  const cRegra = col(/^REGRAS? DE NEG/i);
  // Caminho e campo ficam numa linha de cabeçalho anterior (nas abas de DPS e evento).
  const cabCampo = p.linhas.slice(0, iCab + 1).find((l) => l.some((c) => /^CAMINHO NO XML$/i.test(limpar(c))))?.map(limpar) ?? [];
  const cCaminho = cabCampo.findIndex((c) => /^CAMINHO NO XML$/i.test(c));
  const cCampo = cabCampo.findIndex((c) => /^CAMPO$/i.test(c));
  if (cCod < 0 || cMsg < 0 || cRegra < 0) throw new Error(`${p.nome}: colunas não reconhecidas: ${cab.join(' | ')}`);

  const out: Ocorrencia[] = [];
  let caminho = '';
  let campo = '';
  for (const l of p.linhas.slice(iCab + 1)) {
    // Linha nova de campo: atualiza; linha de continuação (vazia) herda o anterior.
    if (cCaminho >= 0 && !vazio(l[cCaminho])) caminho = l[cCaminho]!;
    if (cCampo >= 0 && !vazio(l[cCampo])) campo = l[cCampo]!;
    const codigo = limpar(l[cCod] ?? '');
    if (!/^E\d{4}$/.test(codigo)) continue;
    const oc: Ocorrencia = { versao, documento, mensagem: limpar(l[cMsg] ?? ''), regra: limpar(l[cRegra] ?? '') };
    const c = cCampo >= 0 && campo ? caminhoCampo(caminho, campo) : undefined;
    if (c) oc.campo = c;
    out.push(Object.assign(oc, { codigo }));
  }
  return out;
}

const porCodigo = new Map<string, Ocorrencia[]>();
const resumo: string[] = [];
for (const f of FONTES) {
  let n = 0;
  for (const p of lerXlsx(readFileSync(join(anexos, f.arquivo)))) {
    for (const oc of ocorrencias(p, f.versao)) {
      const codigo = (oc as Ocorrencia & { codigo: string }).codigo;
      const lista = porCodigo.get(codigo) ?? [];
      lista.push(oc);
      porCodigo.set(codigo, lista);
      n++;
    }
  }
  resumo.push(`${f.arquivo}: ${n} ocorrências`);
}

/** Mensagem mais frequente (empate: a mais longa), ignorando vazias. */
function preferida(textos: string[]): string {
  const cont = new Map<string, number>();
  for (const t of textos) if (t && t !== '-') cont.set(t, (cont.get(t) ?? 0) + 1);
  return [...cont].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] ?? '';
}

// Descritor compacto. Cada código tem uma variante por documento (o mesmo
// código pode ter significados diferentes na DPS e no pedido de evento):
// [mensagem 1.02, mensagem 1.01 se diferente (ou 0), regra se acrescenta algo (ou 0),
//  versões (bit 1 = 1.01, bit 2 = 1.02), documento, campos...]
type Entrada = [string, string | 0, string | 0, number, Documento, ...string[]];
const catalogo: Record<string, Entrada[]> = {};
const corrigidos = new Set<string>();
const naoResolvidos = new Set<string>();

function variante(codigo: string, ocs: Ocorrencia[], documento: Documento): Entrada {
  const m102 = preferida(ocs.filter((o) => o.versao === '1.02').map((o) => o.mensagem));
  const m101 = preferida(ocs.filter((o) => o.versao === '1.01').map((o) => o.mensagem));
  const mensagem = m102 || m101;
  const regra = preferida(ocs.filter((o) => o.versao === (m102 ? '1.02' : '1.01')).map((o) => o.regra));
  const versoes = (ocs.some((o) => o.versao === '1.01') ? 1 : 0) | (ocs.some((o) => o.versao === '1.02') ? 2 : 0);
  const campos = [
    ...new Set(
      ocs
        .map((o) => o.campo)
        .filter((c): c is string => !!c)
        .map((c) => {
          const r = resolverCaminho([v102, v101], c);
          if (!r) naoResolvidos.add(`${codigo} ${c}`);
          else if (r.correcoes.length) corrigidos.add(`${c} -> ${r.caminho}`);
          // Mesmo formato do validador: a partir do elemento assinado.
          return (r?.caminho ?? c).replace(/^DPS\.(?=infDPS\.)/, '').replace(/^pedRegEvento\.(?=infPedReg\.)/, '');
        }),
    ),
  ].sort();
  const regraUtil = regra && regra !== mensagem && !mensagem.includes(regra) ? regra : 0;
  return [mensagem, m101 && m102 && m101 !== m102 ? m101 : 0, regraUtil, versoes, documento, ...campos];
}

for (const codigo of [...porCodigo.keys()].sort()) {
  const ocs = porCodigo.get(codigo)!;
  // Variantes por documento, a mais frequente primeiro.
  const docs = [...new Set(ocs.map((o) => o.documento))].sort(
    (x, y) => ocs.filter((o) => o.documento === y).length - ocs.filter((o) => o.documento === x).length || (x < y ? -1 : 1),
  );
  catalogo[codigo] = docs.flatMap((d) => {
    const doDoc = ocs.filter((o) => o.documento === d);
    const junto = variante(codigo, doDoc, d);
    const v102 = doDoc.filter((o) => o.versao === '1.02');
    const v101 = doDoc.filter((o) => o.versao === '1.01');
    if (!v102.length || !v101.length) return [junto];
    // Campos diferentes entre os leiautes: uma variante por versão (a 1.02 primeiro).
    const a = variante(codigo, v102, d);
    const b = variante(codigo, v101, d);
    return a.slice(5).join() === b.slice(5).join() ? [junto] : [a, b];
  });
}

// Códigos do ADN (distribuição por NSU e eventos da NFS-e): a tabela "Mensagens
// de erro" da descrição do Swagger do ADN Contribuintes. Versões = 4 (bit 3):
// documentado na API do ADN, não nos anexos.
const adn = JSON.parse(readFileSync(join(raiz, 'spec', 'openapi', 'adn-contribuintes.json'), 'utf8')) as { info: { description: string } };
let codigosAdn = 0;
for (const m of adn.info.description.matchAll(/^\|\s*(E\d{3,4})\s*\|\s*(\d{3})\s*\|\s*(.+?)\s*\|\s*$/gm)) {
  const [, codigo, http, mensagem] = m as unknown as [string, string, string, string];
  const v: Entrada = [mensagem, 0, `API do ADN (distribuição e eventos da NFS-e), HTTP ${http}.`, 4, 'distribuicao'];
  (catalogo[codigo] ??= []).push(v);
  codigosAdn++;
}
if (codigosAdn < 10) throw new Error(`só ${codigosAdn} códigos na tabela de erros do Swagger do ADN: o formato mudou?`);

for (const [codigo, o] of Object.entries(OBSERVADOS)) {
  if (catalogo[codigo]) throw new Error(`${codigo} já está nos anexos: tire de observados.ts`);
  // versões = 0: não documentado nos anexos (observado na API real).
  catalogo[codigo] = [[o.mensagem, 0, o.regra, 0, 'recepcao', ...o.campos]];
}
const ordenado = Object.fromEntries(Object.entries(catalogo).sort(([a], [b]) => (a < b ? -1 : 1)));
const codigos = Object.keys(ordenado);
const json = JSON.stringify(ordenado);
const arqCatalogo = join(saida, 'catalogo.ts');
const aviso = '// Gerado por tools/catalogo-erros a partir de spec/anexos (planilhas oficiais) e do Swagger do ADN. Não edite.\n';
const tipos = `${aviso}\n/** Códigos de erro da NFS-e Nacional: os ${codigos.length} dos anexos, do Swagger do ADN e os observados na API real. */\nexport type CodigoErro =\n${codigos.map((c) => `  | '${c}'`).join('\n')};\n`;

function moduloCatalogo(comprimido: string): string {
  return (
    `${aviso}// JSON comprimido (Brotli, base64) de Record<código, variantes por documento: [mensagem, mensagem na 1.01\n` +
    `// (0 = igual), regra (0 = igual à mensagem), versões (bit 1 = 1.01, bit 2 = 1.02, bit 3 = API do ADN, 0 = só observado), documento, ...campos][]>.\n` +
    `// Versão legível: docs/erros.md.\nexport const dados = '${comprimido}';\n`
  );
}

if (process.argv.includes('--conferir')) {
  const texto = existsSync(arqCatalogo) ? readFileSync(arqCatalogo, 'utf8') : '';
  const atual = /dados = '([^']+)'/.exec(texto)?.[1];
  // O módulo inteiro precisa ser o esperado (só os bytes Brotli podem variar), e os dados, o catálogo.
  const semDados = (t: string) => t.replace(/dados = '[^']*'/, "dados = ''");
  let okDados = !!atual && semDados(texto) === semDados(moduloCatalogo(''));
  try {
    okDados &&= isDeepStrictEqual(JSON.parse(brotliDecompressSync(Buffer.from(atual!, 'base64')).toString('utf8')), ordenado);
  } catch {
    okDados = false;
  }
  const okTipos = readFileSync(join(saida, 'codigos.ts'), 'utf8') === tipos;
  const okDoc = readFileSync(join(raiz, 'docs', 'erros.md'), 'utf8') === documentacao();
  console.log(`catálogo ${okDados ? 'em dia' : 'DESATUALIZADO'}, tipos ${okTipos ? 'em dia' : 'DESATUALIZADOS'}, docs/erros.md ${okDoc ? 'em dia' : 'DESATUALIZADO'}`);
  process.exit(okDados && okTipos && okDoc ? 0 : 1);
}

const comprimido = brotliCompressSync(Buffer.from(json), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: json.length },
}).toString('base64');
mkdirSync(saida, { recursive: true });
writeFileSync(arqCatalogo, moduloCatalogo(comprimido));
writeFileSync(join(saida, 'codigos.ts'), tipos);
writeFileSync(join(raiz, 'docs', 'erros.md'), documentacao());
for (const r of resumo) console.log(r);
console.log(`caminhos corrigidos contra o leiaute (${corrigidos.size}):`);
for (const c of [...corrigidos].sort()) console.log(`  ${c}`);
console.log(`caminhos que não existem em nenhum leiaute, mantidos como na planilha (${naoResolvidos.size}):`);
for (const c of [...naoResolvidos].sort()) console.log(`  ${c}`);
const bits = (c: string) => ordenado[c]!.reduce((v, e) => v | e[3], 0);
const so101 = codigos.filter((c) => bits(c) === 1).length;
const so102 = codigos.filter((c) => bits(c) === 2).length;
const multiplos = codigos.filter((c) => ordenado[c]!.length > 1);
console.log(
  `catálogo: ${codigos.length} códigos (só 1.01: ${so101}, só 1.02: ${so102}, do ADN: ${codigosAdn}, observados: ${Object.keys(OBSERVADOS).length}, ` +
    `mensagem diferente entre versões: ${codigos.filter((c) => ordenado[c]!.some((e) => e[1])).length}, ` +
    `com mais de uma variante (documento ou versão): ${multiplos.length}); ${json.length} bytes -> ${comprimido.length} em base64`,
);

function documentacao(): string {
  const esc = (t: string) => t.replace(/\|/g, '\\|').replace(/</g, '&lt;');
  const nomes = { recepcao: 'Recepção (certificado, transmissão, schema)', dps: 'DPS e NFS-e', evento: 'Eventos', distribuicao: 'ADN: distribuição por NSU e eventos da NFS-e' } as const;
  const versoes = (v: number) => (v === 0 ? 'observado na API' : [v & 1 ? '1.01' : '', v & 2 ? '1.02' : '', v & 4 ? 'Swagger do ADN' : ''].filter(Boolean).join(', '));
  let md =
    '# Catálogo de erros da NFS-e Nacional\n\n' +
    '> Gerado por `tools/catalogo-erros` a partir das planilhas oficiais dos anexos I e II (leiautes 1.01 e 1.02, em `spec/anexos/`) e da tabela de erros do Swagger do ADN (`spec/openapi/adn-contribuintes.json`). Não edite à mão.\n\n' +
    `${codigos.length} códigos. No SDK: \`await explicarErro('E0014')\` (\`nfse-lite/erros\`). ` +
    'Os campos usam o mesmo caminho dos erros de validação (`infDPS.toma.CNPJ`). ' +
    'A SEFIN pode devolver um código documentado só numa versão do leiaute (ex.: E0187 aparece só na 1.01, mas volta também para DPS 1.02).\n';
  for (const doc of ['recepcao', 'dps', 'evento', 'distribuicao'] as const) {
    const lista = codigos.flatMap((c) => ordenado[c]!.filter((e) => e[4] === doc).map((e) => [c, e] as const));
    md += `\n## ${nomes[doc]} (${lista.length})\n\n| Código | Mensagem | Regra | Campos | Versões |\n|---|---|---|---|---|\n`;
    for (const [c, e] of lista) {
      const [m, m101, regra, v, , ...campos] = e;
      md += `| ${c} | ${esc(m)}${m101 ? `<br>_1.01:_ ${esc(m101)}` : ''} | ${regra ? esc(regra) : ''} | ${campos.map((x) => '`' + x + '`').join(' ')} | ${versoes(v)} |\n`;
    }
  }
  return md;
}
