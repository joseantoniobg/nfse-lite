/**
 * Assinatura XMLDSig do que o mock devolve, no formato da SEFIN real: C14N
 * exclusiva "com comentários", RSA-SHA256, Reference para o Id do elemento
 * inf*, Signature como irmã seguinte e tags autofechadas.
 *
 * A canonicalização aqui é simplificada (o mock não importa o SDK): vale para
 * o XML que o próprio mock monta, com a DPS e o pedido do cliente na forma
 * canônica, como o nfse-lite gera. Basta abrir as tags autofechadas e tirar a
 * redeclaração do namespace da NFS-e nos documentos embutidos.
 */
import { createHash, sign } from 'node:crypto';
import type { AssinanteMock } from './certificados.ts';

const NFSE = 'http://www.sped.fazenda.gov.br/nfse';
const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const EXC = 'http://www.w3.org/2001/10/xml-exc-c14n#WithComments';

const abrirAutofechadas = (s: string) => s.replace(/<([\w:.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*\/>/g, '<$1$2></$1>');
const canonico = (s: string) => abrirAutofechadas(s).replace(/<(DPS|pedRegEvento) xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse"/g, '<$1');

/**
 * Assina (ou reassina) `<raiz ...><inf Id="...">...</inf>[Signature antiga]</raiz>`:
 * a Signature nova vai logo depois de `</inf>`, no lugar de qualquer coisa que houver até `</raiz>`.
 */
export function assinarXml(xml: string, inf: 'infNFSe' | 'infEvento', quem: AssinanteMock): string {
  const i = xml.indexOf(`<${inf}`);
  const j = xml.lastIndexOf(`</${inf}>`);
  const fimRaiz = xml.lastIndexOf('</');
  if (i < 0 || j < i || fimRaiz < j) return xml; // adulterado demais para assinar: vai como está
  const fim = j + inf.length + 3;
  const elemento = xml.slice(i, fim);
  const abre = elemento.indexOf('>') + 1;
  const apice = `<${inf} xmlns="${NFSE}"${elemento.slice(inf.length + 1, abre)}`;
  const digest = createHash('sha256').update(apice + canonico(elemento.slice(abre))).digest('base64');
  const id = /Id="([^"]*)"/.exec(elemento.slice(0, abre))?.[1] ?? '';
  const signedInfo =
    `<SignedInfo><CanonicalizationMethod Algorithm="${EXC}" /><SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256" />` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature" /><Transform Algorithm="${EXC}" /></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256" /><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const valor = sign('sha256', Buffer.from(canonico(signedInfo).replace('<SignedInfo>', `<SignedInfo xmlns="${DSIG}">`), 'utf8'), quem.chavePrivada).toString('base64');
  const assinatura =
    `<Signature xmlns="${DSIG}">${signedInfo}<SignatureValue>${valor}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${quem.certificadoB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  return xml.slice(0, fim) + assinatura + xml.slice(fimRaiz);
}

/** Como a SEFIN reserializa a DPS embutida na NFS-e: o bloco Signature com tags autofechadas. */
export const reserializar = (dps: string) => dps.replace(/<(CanonicalizationMethod|SignatureMethod|Transform|DigestMethod)( [^>]*)><\/\1>/g, '<$1$2 />');

/** O defeito da consulta de eventos da SEFIN real: o texto vem com dupla codificação UTF-8. */
export const duplaCodificacao = (xml: string) => Buffer.from(xml, 'utf8').toString('latin1');
