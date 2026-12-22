/** DPS e pedidos de evento assinados à mão, para os testes do mock. */
import { createHash, sign } from 'node:crypto';
import { gerarAssinante } from '../src/index.ts';

const NFSE = 'http://www.sped.fazenda.gov.br/nfse';
const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const ASSINANTE = gerarAssinante(30); // RSA-2048, como um A1

/**
 * `<raiz xmlns=NFSE versao="1.02"><inf Id>corpo</inf><Signature/></raiz>`, com C14N
 * inclusiva e RSA-SHA256. `corpo` tem de estar em forma canônica: a forma do
 * `inf` é escrita aqui à mão (o namespace herdado da raiz entra nele), sem
 * passar pelo canonicalizador que está em teste.
 */
export function assinado(raiz: 'DPS' | 'pedRegEvento', inf: 'infDPS' | 'infPedReg', id: string, corpo: string, op: { canonico?: string; xmlInf?: string } = {}): string {
  const canonico = op.canonico ?? `<${inf} xmlns="${NFSE}" Id="${id}">${corpo}</${inf}>`;
  const digest = createHash('sha256').update(canonico).digest('base64');
  const si =
    `<SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></SignatureMethod><Reference URI="#${id}"><Transforms>` +
    `<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform>` +
    `</Transforms><DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const valor = sign('sha256', Buffer.from(si.replace('<SignedInfo>', `<SignedInfo xmlns="${DSIG}">`)), ASSINANTE.chavePrivada).toString('base64');
  const certB64 = ASSINANTE.certificadoB64;
  return (
    `<${raiz} xmlns="${NFSE}" versao="1.02">${op.xmlInf ?? `<${inf} Id="${id}">${corpo}</${inf}>`}<Signature xmlns="${DSIG}">${si}` +
    `<SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo></Signature></${raiz}>`
  );
}
