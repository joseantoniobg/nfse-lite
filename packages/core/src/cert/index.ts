import { readFile } from 'node:fs/promises';
import type { KeyObject, X509Certificate } from 'node:crypto';
import { readPkcs12 } from './pkcs12.ts';
import { icpBrasilIds } from './icp.ts';

export { Pkcs12Error } from './pkcs12.ts';
export type { Pkcs12ErrorCode } from './pkcs12.ts';

export interface CertificadoA1 {
  readonly chavePrivada: KeyObject;
  readonly certificado: X509Certificate;
  readonly cadeia: readonly X509Certificate[];
  /** CNPJ do titular (otherName 2.16.76.1.3.3), quando e-CNPJ. */
  readonly cnpj: string | undefined;
  /** CPF do titular, quando e-CPF (otherName 2.16.76.1.3.1). */
  readonly cpf: string | undefined;
  /** CPF do responsável pela empresa, quando e-CNPJ (otherName 2.16.76.1.3.4). */
  readonly cpfResponsavel: string | undefined;
  readonly validoDe: Date;
  readonly validoAte: Date;
  /** Dias até vencer, arredondado para baixo (negativo se vencido). */
  diasParaVencer(agora?: Date): number;
  /**
   * Chave e certificados em PEM, para o mTLS do node:https. Usamos PEM e não
   * a opção `pfx` do TLS porque o OpenSSL 3 recusa .pfx antigos (RC2).
   */
  paraTls(): { key: string; cert: string };
}

export type OrigemCertificado = { arquivo: string; senha: string } | { pfx: Uint8Array; senha: string };

export async function carregarCertificado(origem: OrigemCertificado): Promise<CertificadoA1> {
  const bytes = 'arquivo' in origem ? await readFile(origem.arquivo) : origem.pfx;
  const { privateKey, certificate, chain } = await readPkcs12(bytes, origem.senha);
  const ids = icpBrasilIds(certificate);
  const validoDe = new Date(certificate.validFrom);
  const validoAte = new Date(certificate.validTo);
  let tls: { key: string; cert: string } | undefined;
  return {
    chavePrivada: privateKey,
    certificado: certificate,
    cadeia: chain,
    cnpj: ids.cnpj,
    cpf: ids.cpf,
    cpfResponsavel: ids.cpfResponsavel,
    validoDe,
    validoAte,
    diasParaVencer: (agora = new Date()) => Math.floor((validoAte.getTime() - agora.getTime()) / 86_400_000),
    paraTls: () =>
      (tls ??= {
        key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        cert: [certificate, ...chain].map((c) => c.toString()).join(''),
      }),
  };
}
