/**
 * Transporte HTTPS com autenticação mútua TLS (certificado A1), conexões
 * reaproveitadas e prazo por requisição. Só node:https.
 */
import { Agent, request } from 'node:https';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ErroComunicacao } from './erros.ts';

export interface RespostaHttp {
  status: number;
  /** Corpo JSON, ou null se vazio ou não-JSON (ex.: página de erro de balanceador). */
  json: Record<string, unknown> | null;
  texto: string;
}

export interface OpcoesTransporte {
  /** Chave e cadeia em PEM, como devolve `CertificadoA1.paraTls()`. */
  tls: { key: string; cert: string };
  /** AC extra a confiar (ex.: um simulador local). Padrão: as ACs do Node. */
  ca?: string | Buffer;
  /** Prazo de cada requisição, em ms. Padrão: 60 s (a SEFIN às vezes demora). */
  timeoutMs?: number;
  /** Conexões simultâneas por host. Padrão: 8. */
  maxConexoes?: number;
  /** Tamanho máximo do corpo da resposta, em bytes. Padrão: 10 MB. */
  limiteResposta?: number;
}

/** Corpo de resposta aceito por padrão (uma NFS-e tem ~10 KB). */
export const LIMITE_RESPOSTA = 10 * 1024 * 1024;
/** XML descompactado aceito (defesa contra bomba de gzip). */
export const LIMITE_XML = 20 * 1024 * 1024;

export interface Transporte {
  requisitar(metodo: string, url: URL, corpo?: unknown): Promise<RespostaHttp>;
  /** Fecha as conexões ociosas. */
  fechar(): void;
}

export function criarTransporte(op: OpcoesTransporte): Transporte {
  const timeoutMs = op.timeoutMs ?? 60_000;
  const limite = op.limiteResposta ?? LIMITE_RESPOSTA;
  // keepAlive evita um handshake TLS (com troca de certificado) a cada chamada.
  const agent = new Agent({ keepAlive: true, maxSockets: op.maxConexoes ?? 8, key: op.tls.key, cert: op.tls.cert, ca: op.ca });

  function requisitar(metodo: string, url: URL, corpo?: unknown): Promise<RespostaHttp> {
    const dados = corpo === undefined ? undefined : Buffer.from(JSON.stringify(corpo));
    return new Promise((resolve, reject) => {
      // "enviado": o pedido saiu inteiro. Depois disso, uma falha é ambígua:
      // a SEFIN pode ter processado sem conseguirmos ler a resposta.
      let enviado = false;
      const req = request(
        url,
        {
          method: metodo,
          agent,
          headers: {
            Accept: 'application/json',
            ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}),
          },
        },
        (res) => {
          const partes: Buffer[] = [];
          let total = 0;
          const declarado = Number(res.headers['content-length']);
          if (declarado > limite) {
            req.destroy();
            return reject(new ErroComunicacao(`resposta de ${url.host} com ${declarado} bytes passa do limite de ${limite}`, true));
          }
          res.on('data', (p: Buffer) => {
            total += p.length;
            if (total > limite) {
              req.destroy();
              reject(new ErroComunicacao(`resposta de ${url.host} passa do limite de ${limite} bytes`, true));
              return;
            }
            partes.push(p);
          });
          res.on('error', (e) => reject(new ErroComunicacao(`resposta interrompida de ${url.host}: ${e.message}`, true, e)));
          res.on('end', () => {
            const texto = Buffer.concat(partes).toString('utf8');
            let json: Record<string, unknown> | null = null;
            try {
              const v: unknown = texto ? JSON.parse(texto) : null;
              if (v && typeof v === 'object' && !Array.isArray(v)) json = v as Record<string, unknown>;
            } catch {
              // corpo não-JSON
            }
            resolve({ status: res.statusCode ?? 0, json, texto });
          });
        },
      );
      req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error(`sem resposta em ${timeoutMs} ms`), { code: 'ETIMEDOUT' })));
      req.on('finish', () => (enviado = true));
      req.on('error', (e) => reject(new ErroComunicacao(`falha de comunicação com ${url.host}: ${e.message}`, enviado, e)));
      req.end(dados);
    });
  }

  return { requisitar, fechar: () => agent.destroy() };
}

export const compactar = (xml: string): string => gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
/**
 * base64 de gzip -> XML. Tolera as variações vistas na SEFIN: a consulta de
 * eventos devolve o gzip em base64 duas vezes ("SDRzSUFB..." = base64 de
 * "H4sIAA..."), e um XML pode vir sem compressão.
 */
export function descompactar(b64: string): string {
  let buf = Buffer.from(b64, 'base64');
  for (let i = 0; i < 2 && !(buf[0] === 0x1f && buf[1] === 0x8b); i++) {
    const s = buf.toString('latin1');
    if (s.startsWith('<')) return buf.toString('utf8');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(s)) break;
    buf = Buffer.from(s, 'base64');
  }
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    try {
      return gunzipSync(buf, { maxOutputLength: LIMITE_XML }).toString('utf8');
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw new RangeError(`XML descompactado passa do limite de ${LIMITE_XML} bytes`);
      throw e;
    }
  }
  if (buf.toString('latin1').startsWith('<')) return buf.toString('utf8');
  throw new Error('conteúdo não é XML em gzip/base64');
}
