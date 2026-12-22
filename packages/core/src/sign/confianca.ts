/**
 * Opções e montagem da conferência de assinatura usada pelos clientes SEFIN e
 * ADN. As âncoras ICP-Brasil só são carregadas na primeira conferência.
 */
import { X509Certificate } from 'node:crypto';
import { AssinaturaInvalida, titularNfseGovBr, verificarAssinatura, type Confianca } from './verificar.ts';

/** Certificado em PEM (um ou vários blocos), DER ou já lido. */
export type CertificadoConfiavel = string | Buffer | X509Certificate;

export interface OpcoesAssinatura {
  /**
   * Raízes em que confiar no lugar da ICP-Brasil v5 (por exemplo, a AC de
   * assinatura de um simulador). Com raízes próprias, o titular padrão aceita
   * qualquer certificado emitido por elas.
   */
  raizes?: readonly CertificadoConfiavel[];
  /** AC intermediárias extras, para quando a SEFIN trocar de AC antes de uma versão nova do SDK. */
  intermediarias?: readonly CertificadoConfiavel[];
  /** Aceita ou não o titular do certificado. Padrão: ICP-Brasil, CN em `*.nfse.gov.br`. */
  titular?: (certificado: X509Certificate) => boolean;
  /**
   * Em que data a validade dos certificados é avaliada nas consultas e no ADN.
   * `processamento` (padrão): a data `dhProc` declarada no documento, para que
   * notas antigas, assinadas com certificado já vencido, continuem valendo.
   * `agora`: a data atual, sempre; documento assinado com certificado vencido
   * é recusado. A resposta da emissão e do registro de evento, que é nova,
   * é sempre avaliada agora.
   */
  validade?: 'processamento' | 'agora';
}

/**
 * Confere `<raiz><inf/><Signature/></raiz>` e devolve o XML conferido: o
 * recebido ou, se só ele conferir, a versão sem a dupla codificação UTF-8 da
 * SEFIN. `recente`: resposta a um pedido nosso (validade avaliada agora).
 * Lança `AssinaturaInvalida`.
 */
export type Conferencia = (xml: string, raiz: 'NFSe' | 'evento', inf: 'infNFSe' | 'infEvento', recente: boolean) => Promise<string>;

function lerCertificados(c: CertificadoConfiavel): X509Certificate[] {
  if (c instanceof X509Certificate) return [c];
  const texto = typeof c === 'string' ? c : c.toString('latin1');
  const pems = texto.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  if (pems) return pems.map((p) => new X509Certificate(p));
  if (typeof c === 'string') throw new TypeError('certificado em texto deve estar em PEM');
  return [new X509Certificate(c)];
}

const b64 = (s: string) => new X509Certificate(Buffer.from(s, 'base64'));

/** undefined quando a conferência está desligada (`assinatura: false`). */
export function criarConferencia(op: OpcoesAssinatura | false | undefined): Conferencia | undefined {
  if (op === false) return undefined;
  const o = op ?? {};
  const raizes = o.raizes?.flatMap(lerCertificados);
  const extras = (o.intermediarias ?? []).flatMap(lerCertificados);
  const titular = o.titular ?? (raizes ? () => true : titularNfseGovBr);
  let confianca: Promise<Confianca> | undefined;
  const montar = async (): Promise<Confianca> => {
    if (raizes) return { raizes, intermediarias: extras, titular };
    const icp = await import('./icp-brasil.ts');
    return { raizes: icp.RAIZES.map(b64), intermediarias: [...icp.INTERMEDIARIAS.map(b64), ...extras], titular };
  };
  const naData = (o.validade ?? 'processamento') === 'processamento';
  return async (xml, raiz, inf, recente) => {
    confianca ??= montar();
    const c = await confianca;
    const op = { naDataDoProcessamento: naData && !recente };
    try {
      verificarAssinatura(xml, raiz, inf, c, op);
      return xml;
    } catch (e) {
      // A SEFIN devolve texto com dupla codificação, mas assina o certo: só aceita o conserto que a assinatura confirma.
      const consertado = consertarCodificacao(xml);
      if (!(e instanceof AssinaturaInvalida) || consertado === xml) throw e;
      try {
        verificarAssinatura(consertado, raiz, inf, c, op);
      } catch {
        throw e;
      }
      return consertado;
    }
  };
}

/**
 * Desfaz a dupla codificação UTF-8 que a SEFIN real comete na consulta de
 * eventos ("Substituição" chega como "SubstituiÃ§Ã£o"; a assinatura cobre o
 * texto certo). Só troca quando todo caractere cabe em Latin-1 e os bytes
 * formam UTF-8 válido. Os clientes só usam o resultado quando a assinatura
 * dele confere e a do original não.
 */
export function consertarCodificacao(xml: string): string {
  if (!/[\u0080-\u00ff]/.test(xml) || /[^\u0000-\u00ff]/.test(xml)) return xml;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(xml, 'latin1'));
  } catch {
    return xml;
  }
}

export { AssinaturaInvalida };
