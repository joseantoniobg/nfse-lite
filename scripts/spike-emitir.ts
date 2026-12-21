// Spike da S0: monta uma DPS v1.02 mínima, assina com o assinador nativo e,
// com --enviar, manda para a PRODUÇÃO RESTRITA (homologação, sem efeito fiscal).
//
//   node scripts/spike-emitir.ts [--enviar] [--alg sha1|sha256] [--nacional] [--com-indop]
//
// Padrão: exportação para um cliente fictício nos EUA. --nacional exige um
// tomador real em NFSE_SPIKE_TOMADOR (CNPJ conferido no cadastro da Receita).
//
// Lê NFSE_CERT_ARQUIVO e NFSE_CERT_SENHA de .env.local e os dados do prestador
// de NFSE_PREST_* (veja .env.local.example). Grava os XMLs em spike-out/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { carregarCertificado } from '../packages/core/src/cert/index.ts';
import { assinarDocumento, type AlgoritmoAssinatura } from '../packages/core/src/sign/xmldsig.ts';
import { group, leaf } from '../packages/core/src/xml/writer.ts';

const raiz = join(import.meta.dirname, '..');
const env = Object.fromEntries(
  readFileSync(join(raiz, '.env.local'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2]!.replace(/^(['"])(.*)\1$/, '$2')]),
) as Record<string, string | undefined>;
Object.assign(env, Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('NFSE_'))));

const enviar = process.argv.includes('--enviar');
function obrigatorio(nome: string): string {
  const v = env[nome];
  if (!v) throw new Error(`defina ${nome} no .env.local (modo --nacional)`);
  return v;
}
const exportacao = !process.argv.includes('--nacional');
const algIdx = process.argv.indexOf('--alg');
const alg = (algIdx >= 0 ? process.argv[algIdx + 1] : 'sha1') as AlgoritmoAssinatura;
const NS = 'http://www.sped.fazenda.gov.br/nfse';
const SEFIN = 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional';

const cert = await carregarCertificado({ arquivo: env.NFSE_CERT_ARQUIVO!, senha: env.NFSE_CERT_SENHA ?? '' });
const cnpj = cert.cnpj!;
const municipio = env.NFSE_PREST_MUNICIPIO;
if (!municipio || !/^\d{7}$/.test(municipio)) throw new Error('defina NFSE_PREST_MUNICIPIO (código IBGE, 7 dígitos) no .env.local');
const serie = env.NFSE_SPIKE_SERIE ?? '900';
// Número novo a cada execução, para não colidir com DPS anteriores da série.
const numero = String(Math.floor(Date.now() / 1000) % 1_000_000_000);

const agora = new Date(Date.now() - 30_000); // folga: a SEFIN rejeita dhEmi no futuro
const dhEmi = new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + '-03:00';
const dCompet = dhEmi.slice(0, 10);
const id = `DPS${municipio}2${cnpj.padStart(14, '0')}${serie.padStart(5, '0')}${numero.padStart(15, '0')}`;

const infDPS =
  `<infDPS Id="${id}">` +
  leaf('tpAmb', '2') +
  leaf('dhEmi', dhEmi) +
  leaf('verAplic', 'nfse-lite-0.0.0') +
  leaf('serie', serie) +
  leaf('nDPS', numero) +
  leaf('dCompet', dCompet) +
  leaf('tpEmit', '1') +
  leaf('finNFSe', '0') +
  leaf('cLocEmi', municipio) +
  group(
    'prest',
    leaf('CNPJ', cnpj),
    leaf('IM', env.NFSE_PREST_IM),
    group('regTrib', leaf('opSimpNac', env.NFSE_PREST_OPSIMPNAC ?? '3'), leaf('regApTribSN', '1'), leaf('regEspTrib', '0')),
  ) +
  (exportacao
    ? // Exportação para um cliente fictício nos EUA: NIF não é conferido em cadastro.
      group(
        'toma',
        leaf('NIF', '123456789'),
        leaf('xNome', 'NFSE-LITE TEST CLIENT INC'),
        group(
          'end',
          group('endExt', leaf('cPais', 'US'), leaf('cEndPost', '10001'), leaf('xCidade', 'New York'), leaf('xEstProvReg', 'NY')),
          leaf('xLgr', 'Test Street'),
          leaf('nro', '1'),
          leaf('xBairro', 'NI'),
        ),
      )
    : // Nacional: o CNPJ do tomador é conferido no cadastro da Receita (E0244) e não pode ser o prestador (E0202).
      group(
        'toma',
        leaf('CNPJ', obrigatorio('NFSE_SPIKE_TOMADOR')),
        leaf('xNome', obrigatorio('NFSE_SPIKE_TOMADOR_NOME')),
        group(
          'end',
          group('endNac', leaf('cMun', obrigatorio('NFSE_SPIKE_TOMADOR_MUNICIPIO')), leaf('CEP', obrigatorio('NFSE_SPIKE_TOMADOR_CEP'))),
          leaf('xLgr', obrigatorio('NFSE_SPIKE_TOMADOR_LGR')),
          leaf('nro', env.NFSE_SPIKE_TOMADOR_NRO ?? 'S/N'),
          leaf('xCpl', env.NFSE_SPIKE_TOMADOR_CPL),
          leaf('xBairro', obrigatorio('NFSE_SPIKE_TOMADOR_BAIRRO')),
        ),
      )) +
  leaf('indDest', '0') +
  group(
    'serv',
    group('locPrest', leaf('cLocPrestacao', exportacao ? municipio : (env.NFSE_SPIKE_LOCPREST ?? municipio))),
    group(
      'cServ',
      leaf('cTribNac', exportacao ? '010101' : obrigatorio('NFSE_SPIKE_CTRIBNAC')),
      leaf('cNBS', exportacao ? '115022000' : obrigatorio('NFSE_SPIKE_NBS')),
      leaf('xDescServ', 'Teste de integração do nfse-lite (produção restrita).'),
    ),
    exportacao
      ? group(
          'comExt',
          leaf('mdPrestacao', '1'), // transfronteiriço
          leaf('vincPrest', '0'),
          leaf('tpMoeda', '840'), // USD
          leaf('mecAFComexP', '01'),
          leaf('mecAFComexT', '01'),
          leaf('movTempBens', '1'),
          leaf('mdic', '0'),
        )
      : '',
  ) +
  group(
    'valores',
    group('vServPrest', leaf('vServ', '5.00')),
    group(
      'trib',
      group('tribMun', leaf('tribISSQN', exportacao ? '3' : '1'), exportacao ? leaf('cPaisResult', 'US') : '', leaf('tpRetISSQN', '1')),
      group('totTrib', leaf('pTotTribSN', '2.00')),
    ),
  ) +
  (exportacao
    ? // Imunidade na exportação. cIndOp só com --com-indop (a NT 009 o dispensa para CST 410).
      group(
        'IBSCBS',
        process.argv.includes('--com-indop') ? leaf('cIndOp', '100302') : '',
        group('valores', group('trib', leaf('CST', '410'), leaf('cClassTrib', '410004'))),
      )
    : group('IBSCBS', leaf('cIndOp', '100301'), group('valores', group('trib', leaf('CST', '000'), leaf('cClassTrib', '000001'))))) +
  `</infDPS>`;

const t0 = performance.now();
const xml = assinarDocumento({ raiz: 'DPS', namespace: NS, atributos: { versao: '1.02' }, elemento: infDPS }, cert, alg);
const assinarMs = performance.now() - t0;

const saida = join(raiz, 'spike-out');
mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, `${id}.xml`), xml);
console.log({ id, alg, assinarMs: +assinarMs.toFixed(2), bytes: xml.length, arquivo: `spike-out/${id}.xml` });

if (!enviar) process.exit(0);

const corpo = Buffer.from(JSON.stringify({ dpsXmlGZipB64: gzipSync(xml).toString('base64') }));
const { key, cert: certPem } = cert.paraTls();
const t1 = performance.now();
const resposta = await new Promise<{ status: number; texto: string }>((resolve, reject) => {
  const req = request(
    new URL(SEFIN + '/nfse'),
    {
      method: 'POST',
      key,
      cert: certPem,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': corpo.length },
      timeout: 60_000,
    },
    (res) => {
      const partes: Buffer[] = [];
      res.on('data', (p: Buffer) => partes.push(p));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, texto: Buffer.concat(partes).toString('utf8') }));
    },
  );
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', reject);
  req.end(corpo);
});
const envioMs = performance.now() - t1;

let json: Record<string, unknown> | undefined;
try {
  json = JSON.parse(resposta.texto);
} catch {}
const nfseB64 = json && (json.nfseXmlGZipB64 as string | undefined);
if (nfseB64) {
  const nfse = gunzipSync(Buffer.from(nfseB64, 'base64')).toString('utf8');
  writeFileSync(join(saida, `${id}.nfse.xml`), nfse);
  delete json!.nfseXmlGZipB64;
}
console.dir({ status: resposta.status, envioMs: Math.round(envioMs), resposta: json ?? resposta.texto.slice(0, 800) }, { depth: 6 });
