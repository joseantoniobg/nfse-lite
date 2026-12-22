/**
 * Assinatura XMLDSig enveloped dos DF-e (DPS e pedido de evento), sobre
 * node:crypto. Funciona porque o elemento assinado sai do nosso writer já
 * canônico: o único ajuste de C14N é a declaração do namespace padrão que o
 * elemento herda da raiz.
 */
import { hash, sign } from 'node:crypto';
import type { KeyObject, X509Certificate } from 'node:crypto';
import { escapeAttr } from '../xml/writer.ts';

export const DSIG_NS = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature';

const ALGORITHMS = {
  sha1: {
    hash: 'sha1',
    signature: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1',
    digest: 'http://www.w3.org/2000/09/xmldsig#sha1',
  },
  sha256: {
    hash: 'sha256',
    signature: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
    digest: 'http://www.w3.org/2001/04/xmlenc#sha256',
  },
} as const;

export type AlgoritmoAssinatura = keyof typeof ALGORITHMS;

export interface DocumentoAssinavel {
  /** Elemento raiz, por exemplo `DPS` ou `pedRegEvento`. */
  raiz: string;
  /** Namespace padrão da raiz (herdado pelo elemento assinado). */
  namespace: string;
  /** Atributos da raiz além do xmlns, por exemplo `{ versao: '1.02' }`. */
  atributos: Record<string, string>;
  /** Elemento assinado, como saiu do writer: `<infDPS Id="...">...</infDPS>`. */
  elemento: string;
}

export interface Assinante {
  chavePrivada: KeyObject;
  certificado: X509Certificate;
}

function idOf(element: string): { name: string; id: string } {
  const m = /^<([A-Za-z_][\w.-]*) Id="([^"]+)">/.exec(element);
  if (!m) throw new Error('o elemento assinado deve começar com <nome Id="..."> e não ter outros atributos');
  return { name: m[1]!, id: m[2]! };
}

/**
 * Monta o documento completo e assinado: raiz, elemento assinado e a
 * `<Signature>` como irmã seguinte, no namespace padrão (sem prefixo `ds:`,
 * que a SEFIN rejeita com E1228).
 */
export function assinarDocumento(doc: DocumentoAssinavel, quem: Assinante, algoritmo: AlgoritmoAssinatura = 'sha256'): string {
  const alg = Object.hasOwn(ALGORITHMS, algoritmo) ? ALGORITHMS[algoritmo] : undefined;
  if (!alg) throw new RangeError(`algoritmo de assinatura desconhecido: ${String(algoritmo)} (use sha1 ou sha256)`);
  const { name, id } = idOf(doc.elemento);

  // C14N do elemento fora do documento: o namespace herdado vem antes dos atributos.
  const canonical = `<${name} xmlns="${escapeAttr(doc.namespace)}"` + doc.elemento.slice(name.length + 1);
  const digest = hash(alg.hash, canonical, 'base64');

  const signedInfoBody =
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="${alg.signature}"></SignatureMethod>` +
    `<Reference URI="#${escapeAttr(id)}">` +
    `<Transforms><Transform Algorithm="${ENVELOPED}"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="${alg.digest}"></DigestMethod>` +
    `<DigestValue>${digest}</DigestValue>` +
    `</Reference>`;
  const signedInfoCanonical = `<SignedInfo xmlns="${DSIG_NS}">${signedInfoBody}</SignedInfo>`;
  const signatureValue = sign(alg.hash, Buffer.from(signedInfoCanonical, 'utf8'), quem.chavePrivada).toString('base64');
  const certificate = quem.certificado.raw.toString('base64');

  const signature =
    `<Signature xmlns="${DSIG_NS}">` +
    `<SignedInfo>${signedInfoBody}</SignedInfo>` +
    `<SignatureValue>${signatureValue}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certificate}</X509Certificate></X509Data></KeyInfo>` +
    `</Signature>`;

  const attrs = Object.keys(doc.atributos)
    .sort()
    .map((k) => ` ${k}="${escapeAttr(doc.atributos[k]!)}"`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><${doc.raiz} xmlns="${escapeAttr(doc.namespace)}"${attrs}>${doc.elemento}${signature}</${doc.raiz}>`;
}
