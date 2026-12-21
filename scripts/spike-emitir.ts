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
import { gerarDps, idDps, type V102 } from '../packages/core/src/dps/index.ts';
import type { AlgoritmoAssinatura } from '../packages/core/src/sign/xmldsig.ts';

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
const id = idDps({ municipio, inscricao: cnpj, serie, numero });

const tomador: V102.TCInfoPessoa = exportacao
  ? // Exportação para um cliente fictício nos EUA: NIF não é conferido em cadastro.
    {
      NIF: '123456789',
      xNome: 'NFSE-LITE TEST CLIENT INC',
      end: { endExt: { cPais: 'US', cEndPost: '10001', xCidade: 'New York', xEstProvReg: 'NY' }, xLgr: 'Test Street', nro: '1', xBairro: 'NI' },
    }
  : // Nacional: o CNPJ do tomador é conferido no cadastro da Receita (E0244) e não pode ser o prestador (E0202).
    {
      CNPJ: obrigatorio('NFSE_SPIKE_TOMADOR'),
      xNome: obrigatorio('NFSE_SPIKE_TOMADOR_NOME'),
      end: {
        endNac: { cMun: obrigatorio('NFSE_SPIKE_TOMADOR_MUNICIPIO'), CEP: obrigatorio('NFSE_SPIKE_TOMADOR_CEP') },
        xLgr: obrigatorio('NFSE_SPIKE_TOMADOR_LGR'),
        nro: env.NFSE_SPIKE_TOMADOR_NRO ?? 'S/N',
        xCpl: env.NFSE_SPIKE_TOMADOR_CPL,
        xBairro: obrigatorio('NFSE_SPIKE_TOMADOR_BAIRRO'),
      },
    };

const infDPS: V102.TCInfDPS = {
  Id: id,
  tpAmb: '2',
  dhEmi,
  verAplic: 'nfse-lite-0.0.0',
  serie,
  nDPS: numero,
  dCompet,
  tpEmit: '1',
  finNFSe: '0',
  cLocEmi: municipio,
  prest: { CNPJ: cnpj, IM: env.NFSE_PREST_IM, regTrib: { opSimpNac: (env.NFSE_PREST_OPSIMPNAC ?? '3') as V102.TSOpSimpNac, regApTribSN: '1', regEspTrib: '0' } },
  toma: tomador,
  indDest: '0',
  serv: {
    locPrest: { cLocPrestacao: exportacao ? municipio : (env.NFSE_SPIKE_LOCPREST ?? municipio) },
    cServ: {
      cTribNac: exportacao ? '010101' : obrigatorio('NFSE_SPIKE_CTRIBNAC'),
      cNBS: exportacao ? '115022000' : obrigatorio('NFSE_SPIKE_NBS'),
      xDescServ: 'Teste de integração do nfse-lite (produção restrita).',
    },
    // transfronteiriço, USD
    comExt: exportacao
      ? { mdPrestacao: '1', vincPrest: '0', tpMoeda: '840', mecAFComexP: '01', mecAFComexT: '01', movTempBens: '1', mdic: '0' }
      : undefined,
  },
  valores: {
    vServPrest: { vServ: '5.00' },
    trib: {
      tribMun: { tribISSQN: exportacao ? '3' : '1', cPaisResult: exportacao ? 'US' : undefined, tpRetISSQN: '1' },
      totTrib: { pTotTribSN: '2.00' },
    },
  },
  IBSCBS: exportacao
    ? // Imunidade na exportação. cIndOp só com --com-indop (a NT 009 o dispensa para CST 410).
      { cIndOp: process.argv.includes('--com-indop') ? '100302' : undefined, valores: { trib: { CST: '410', cClassTrib: '410004' } } }
    : { cIndOp: '100301', valores: { trib: { CST: '000', cClassTrib: '000001' } } },
};

const t0 = performance.now();
const xml = await gerarDps('1.02', infDPS, { certificado: cert, algoritmo: alg });
const assinarMs = performance.now() - t0;

const saida = join(raiz, 'spike-out');
mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, `${id}.xml`), xml);
console.log({ id, alg, validarEAssinarMs: +assinarMs.toFixed(2), bytes: xml.length, arquivo: `spike-out/${id}.xml` });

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
