// Travas determinísticas do projeto. Saída 1 se alguma BLOQUEIA.
//
//   node scripts/gates.ts
//
// 1. Zero dependências de runtime: package.json sem dependencies e todo import
//    de packages/core/src, packages/mock/src e packages/mcp/src relativo ou
//    "node:". O mock não importa o SDK; o mcp só importa o próprio código e o
//    do core (que vai embutido no pacote).
// 2. Orçamento de tamanho: compila para uma pasta temporária e mede o caminho
//    de emissão (gzip) e o JS de runtime.
// 3. Privacidade: nenhum valor do .env.local (dados reais de prestador e
//    tomador) em arquivo versionável. Os valores nunca são impressos.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { carregarCertificado } from '../packages/core/src/cert/index.ts';

const raiz = join(import.meta.dirname, '..');
const core = join(raiz, 'packages', 'core');
const bloqueios: string[] = [];
const ok = (m: string) => console.log(`ok        ${m}`);
const bloqueia = (m: string) => {
  bloqueios.push(m);
  console.log(`BLOQUEIA  ${m}`);
};

// ---------- 1. zero dependências ----------
const pacotes = ['core', 'mock', 'mcp'].map((p) => join(raiz, 'packages', p));
for (const dir of pacotes) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Record<string, unknown>;
  for (const campo of ['dependencies', 'peerDependencies', 'optionalDependencies', 'bundledDependencies']) {
    const v = pkg[campo];
    if (v && Object.keys(v as object).length) bloqueia(`${relative(raiz, dir)}/package.json tem ${campo}: ${Object.keys(v as object).join(', ')}`);
  }
}

function arquivos(dir: string, filtro: (f: string) => boolean): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && filtro(e.name))
    .map((e) => join(e.parentPath, e.name));
}
let imports = 0;
for (const f of pacotes.flatMap((d) => arquivos(join(d, 'src'), (n) => n.endsWith('.ts')))) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:^|[^.\w])(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = (m[1] ?? m[2])!;
    imports++;
    if (!spec.startsWith('.') && !spec.startsWith('node:')) bloqueia(`${relative(raiz, f)} importa "${spec}" (só relativo ou node:)`);
    if (f.includes(`${join('packages', 'mock', 'src')}`) && !spec.startsWith('node:') && !join(f, '..', spec).includes(join('packages', 'mock', 'src')))
      bloqueia(`${relative(raiz, f)} importa "${spec}": o mock não depende do SDK (serve a qualquer cliente)`);
    if (f.includes(join('packages', 'mcp', 'src')) && spec.startsWith('.') && ![join('packages', 'mcp', 'src'), join('packages', 'core', 'src')].some((d) => join(f, '..', spec).includes(d)))
      bloqueia(`${relative(raiz, f)} importa "${spec}": o mcp só embute o próprio código e o do core`);
  }
}
if (!bloqueios.length) ok(`zero dependências em core, mock e mcp (${imports} imports, todos relativos ou node:)`);

// ---------- 2. tamanho ----------
const ORCAMENTO_EMISSAO_GZ = 50 * 1024;
const ORCAMENTO_RUNTIME_JS = 200 * 1024; // sem os dados carregados sob demanda (catálogo de erros)
const ORCAMENTO_CATALOGO = 45 * 1024;
const ORCAMENTO_REVOGACAO_GZ = 8 * 1024;
const out = mkdtempSync(join(tmpdir(), 'nfse-lite-gate-'));
try {
  execFileSync(join(raiz, 'node_modules', '.bin', 'tsc'), ['-p', core, '--outDir', out, '--declaration', 'false'], { stdio: 'pipe' });
  const todos = arquivos(out, (n) => n.endsWith('.js'));
  const ehCatalogo = (f: string) => /erros[\\/]generated[\\/]catalogo\.js$/.test(f);
  const catalogo = todos.filter(ehCatalogo).reduce((s, f) => s + statSync(f).size, 0);
  const js = todos.filter((f) => !ehCatalogo(f));
  const runtime = js.reduce((s, f) => s + statSync(f).size, 0);
  // Caminho de emissão: o que cert, dps e sefin alcançam por import (estático ou
  // dinâmico), menos o outro leiaute, o catálogo de erros e a revogação (opcional,
  // `assinatura.revogacao`), os três sob demanda. Módulos fora da emissão (adn, erros) não contam.
  const ehRevogacao = (f: string) => /sign[\\/]revogacao\.js$/.test(f);
  const foraDaEmissao = (f: string) => /v1_01\.schema\.js$/.test(f) || ehCatalogo(f) || ehRevogacao(f);
  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  const caminho = (entradas: string[]) => {
    const alcancados = new Set<string>();
    const fila = entradas.map((m) => join(out, m));
    for (let f = fila.pop(); f; f = fila.pop()) {
      if (alcancados.has(f) || foraDaEmissao(f)) continue;
      if (!existsSync(f)) throw new Error(`módulo do caminho de emissão não encontrado: ${relative(out, f)}`);
      alcancados.add(f);
      for (const m of readFileSync(f, 'utf8').matchAll(/(?:^|[^.\w])(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g))
        fila.push(join(dirname(f), (m[1] ?? m[2])!));
    }
    const emissao = js.filter((f) => alcancados.has(f));
    return { gz: gzipSync(Buffer.concat(emissao.map((f) => readFileSync(f)))).length, n: emissao.length };
  };
  const base = ['cert/index.js', 'dps/index.js', 'sefin/index.js'];
  const e1 = caminho(base);
  (e1.gz <= ORCAMENTO_EMISSAO_GZ ? ok : bloqueia)(`caminho de emissão ${kb(e1.gz)} gzip, ${e1.n} módulos (orçamento ${kb(ORCAMENTO_EMISSAO_GZ)})`);
  // Com o montador de DPS (nfse-lite/montar), que traz as regras do IBS/CBS.
  const e2 = caminho([...base, 'dps/montar.js']);
  (e2.gz <= ORCAMENTO_EMISSAO_GZ ? ok : bloqueia)(`caminho de emissão com o montador ${kb(e2.gz)} gzip, ${e2.n} módulos (orçamento ${kb(ORCAMENTO_EMISSAO_GZ)})`);
  (runtime <= ORCAMENTO_RUNTIME_JS ? ok : bloqueia)(`JS de runtime ${kb(runtime)} (orçamento ${kb(ORCAMENTO_RUNTIME_JS)})`);
  // Fora do caminho só enquanto ninguém a importa de forma estática.
  const estatica = js.filter((f) => /(?:^|[^.\w])(?:import|export)\s[^'"]*?from\s*['"][^'"]*revogacao\.js['"]/m.test(readFileSync(f, 'utf8')));
  if (estatica.length) bloqueia(`revogação importada de forma estática em ${estatica.map((f) => relative(out, f)).join(', ')}`);
  const revogacao = gzipSync(Buffer.concat(js.filter(ehRevogacao).map((f) => readFileSync(f)))).length;
  (revogacao > 100 && revogacao <= ORCAMENTO_REVOGACAO_GZ ? ok : bloqueia)(`revogação (OCSP e LCR) ${kb(revogacao)} gzip, sob demanda (orçamento ${kb(ORCAMENTO_REVOGACAO_GZ)})`);
  (catalogo > 0 && catalogo <= ORCAMENTO_CATALOGO ? ok : bloqueia)(`catálogo de erros ${kb(catalogo)}, sob demanda (orçamento ${kb(ORCAMENTO_CATALOGO)})`);
} catch (e) {
  bloqueia(`build falhou: ${(e as { stdout?: Buffer }).stdout?.toString().slice(0, 500) ?? e}`);
} finally {
  rmSync(out, { recursive: true, force: true });
}

// ---------- 3. privacidade ----------
const envLocal = join(raiz, '.env.local');
if (!existsSync(envLocal)) {
  ok('privacidade: sem .env.local, nada a conferir');
} else {
  const segredos: { nome: string; agulha: string; numerico: boolean }[] = [];
  // Códigos de classificação pública (tabelas nacionais), não identificam ninguém.
  const PUBLICOS = new Set(['NFSE_SPIKE_NBS', 'NFSE_SPIKE_CTRIBNAC', 'NFSE_PREST_OPSIMPNAC', 'NFSE_SPIKE_SERIE']);
  const env: Record<string, string> = {};
  for (const linha of readFileSync(envLocal, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const [, nome, bruto] = m as unknown as [string, string, string];
    const valor = bruto.replace(/^(['"])(.*)\1$/, '$2');
    env[nome] = valor;
    if (!valor || nome.endsWith('_SENHA') || PUBLICOS.has(nome)) continue; // a senha só abre o certificado abaixo
    if (nome.endsWith('_ARQUIVO')) {
      const base = valor.split('/').pop()!;
      if (base.length >= 6) segredos.push({ nome: `${nome} (nome do arquivo)`, agulha: base.toLowerCase(), numerico: false });
      continue;
    }
    const digitos = valor.replace(/\D/g, '');
    if (/^[\d.\-/ ]+$/.test(valor)) {
      if (digitos.length >= 7) segredos.push({ nome, agulha: digitos, numerico: true });
    } else if (valor.length >= 6) {
      segredos.push({ nome, agulha: valor.toLowerCase(), numerico: false });
    }
  }
  // Identificação do titular do certificado (CNPJ, CPF do responsável).
  if (env.NFSE_CERT_ARQUIVO && existsSync(env.NFSE_CERT_ARQUIVO)) {
    try {
      const c = await carregarCertificado({ arquivo: env.NFSE_CERT_ARQUIVO, senha: env.NFSE_CERT_SENHA ?? '' });
      for (const [nome, v] of [['CNPJ do certificado', c.cnpj], ['CPF do certificado', c.cpf], ['CPF do responsável', c.cpfResponsavel]] as const) {
        if (v) segredos.push({ nome, agulha: v, numerico: true });
      }
    } catch (e) {
      bloqueia(`privacidade: não abriu o certificado do .env.local (${(e as Error).message})`);
    }
  }
  // Arquivos versionáveis: rastreados + novos não ignorados.
  const lista = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: raiz, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && existsSync(join(raiz, f)) && statSync(join(raiz, f)).isFile());
  let achados = 0;
  for (const f of lista) {
    const buf = readFileSync(join(raiz, f));
    if (buf.includes(0)) continue; // binário
    const texto = buf.toString('utf8');
    const baixo = texto.toLowerCase();
    const soDigitos = texto.replace(/[.\-/]/g, ''); // pega CNPJ/CEP formatados
    for (const s of segredos) {
      const onde = s.numerico ? soDigitos : baixo;
      if (onde.includes(s.agulha)) {
        achados++;
        bloqueia(`privacidade: valor de ${s.nome} aparece em ${f}`);
      }
    }
  }
  if (!achados) ok(`privacidade: ${segredos.length} valores do .env.local ausentes de ${lista.length} arquivos versionáveis`);
}

if (bloqueios.length) {
  console.log(`\n${bloqueios.length} bloqueio(s).`);
  process.exit(1);
}
