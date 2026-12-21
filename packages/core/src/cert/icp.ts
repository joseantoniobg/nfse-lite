/**
 * Campos ICP-Brasil do certificado: CNPJ e CPF ficam no subjectAltName,
 * como otherName (DOC-ICP-04). O Node não decodifica otherName, então
 * lemos a extensão direto do DER.
 */
import type { X509Certificate } from 'node:crypto';
import * as der from './der.ts';

const SAN = '2.5.29.17';
/** CNPJ da pessoa jurídica titular. */
const OID_CNPJ = '2.16.76.1.3.3';
/** Dados do responsável (PF): nascimento (8) + CPF (11) + ... */
const OID_PF = '2.16.76.1.3.1';

export interface IcpBrasilIds {
  cnpj?: string;
  cpf?: string;
}

function text(node: der.Node): string {
  // O valor vem como OCTET STRING, PrintableString, UTF8String ou IA5String.
  const base = node.tag & ~0x20;
  const bytes = base === der.TAG.OCTET_STRING ? der.octets(node) : node.content;
  return Buffer.from(bytes).toString('latin1');
}

export function icpBrasilIds(cert: X509Certificate): IcpBrasilIds {
  const out: IcpBrasilIds = {};
  try {
    const [tbs] = der.seq(der.parse(cert.raw), 'Certificate');
    const extsWrapper = der.seq(tbs, 'TBSCertificate').find((n) => der.isContext(n, 3));
    if (!extsWrapper) return out;
    for (const ext of der.seq(der.children(extsWrapper)[0], 'Extensions')) {
      const parts = der.seq(ext, 'Extension');
      if (der.oid(parts[0]) !== SAN) continue;
      const value = der.octets(parts[parts.length - 1], 'extnValue');
      for (const name of der.seq(der.parse(value), 'GeneralNames')) {
        if (!der.isContext(name, 0) || !name.constructed) continue; // só otherName
        const [typeId, wrapped] = der.children(name);
        if (!wrapped || !der.isContext(wrapped, 0)) continue;
        const inner = der.children(wrapped)[0];
        if (!inner) continue;
        const type = der.oid(typeId);
        const digits = text(inner).replace(/\D/g, '');
        if (type === OID_CNPJ && digits.length >= 14) out.cnpj = digits.slice(0, 14);
        if (type === OID_PF && digits.length >= 19) {
          const cpf = digits.slice(8, 19);
          if (!/^0+$/.test(cpf)) out.cpf = cpf;
        }
      }
    }
  } catch {
    // Certificado sem SAN legível: devolve o que tiver encontrado.
  }
  return out;
}
