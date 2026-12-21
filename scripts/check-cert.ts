// Confere o certificado A1 real sem expor segredos: lê NFSE_CERT_ARQUIVO e
// NFSE_CERT_SENHA de .env.local (fora do git) e imprime só dados públicos.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { carregarCertificado } from '../packages/core/src/cert/index.ts';

const env = Object.fromEntries(
  readFileSync(join(import.meta.dirname, '..', '.env.local'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2]!.replace(/^(['"])(.*)\1$/, '$2')]),
);
const t = performance.now();
const cert = await carregarCertificado({ arquivo: env.NFSE_CERT_ARQUIVO!, senha: env.NFSE_CERT_SENHA ?? '' });
console.log({
  titular: cert.certificado.subject.split('\n').find((l) => l.startsWith('CN=')),
  emissor: cert.certificado.issuer.split('\n').find((l) => l.startsWith('CN=')),
  cnpj: cert.cnpj,
  cpfResponsavel: cert.cpfResponsavel ? `***.${cert.cpfResponsavel.slice(3, 6)}.***-**` : undefined,
  validoAte: cert.validoAte.toISOString().slice(0, 10),
  diasParaVencer: cert.diasParaVencer(),
  tipoChave: `${cert.chavePrivada.asymmetricKeyType} ${cert.chavePrivada.asymmetricKeyDetails?.modulusLength} bits`,
  cadeia: cert.cadeia.length,
  leituraMs: +(performance.now() - t).toFixed(1),
});
