/**
 * CA e certificado de servidor gerados na hora, sem OpenSSL nem dependências:
 * um escritor DER mínimo e `node:crypto` (chaves EC P-256, ECDSA com SHA-256).
 * Servem para o TLS do mock e para a assinatura das NFS-e e dos eventos que
 * ele devolve (RSA, como a SEFIN); o certificado de cliente é o do usuário.
 */
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { isIP } from 'node:net';

// ---------- DER ----------
function tamanho(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const b: number[] = [];
  for (let x = n; x > 0; x >>= 8) b.unshift(x & 0xff);
  return Buffer.from([0x80 | b.length, ...b]);
}
const tlv = (tag: number, conteudo: Buffer): Buffer => Buffer.concat([Buffer.from([tag]), tamanho(conteudo.length), conteudo]);
const seq = (...partes: Buffer[]) => tlv(0x30, Buffer.concat(partes));
const conjunto = (...partes: Buffer[]) => tlv(0x31, Buffer.concat(partes));
const explicito = (n: number, conteudo: Buffer) => tlv(0xa0 + n, conteudo);
const octetos = (b: Buffer) => tlv(0x04, b);
const bits = (b: Buffer, naoUsados = 0) => tlv(0x03, Buffer.concat([Buffer.from([naoUsados]), b]));
const VERDADEIRO = Buffer.from([0x01, 0x01, 0xff]);

function inteiro(b: Buffer): Buffer {
  let i = 0;
  while (i < b.length - 1 && b[i] === 0 && !(b[i + 1]! & 0x80)) i++;
  const v = b.subarray(i);
  return tlv(0x02, v[0]! & 0x80 ? Buffer.concat([Buffer.from([0]), v]) : v);
}

function oid(texto: string): Buffer {
  const [a, b, ...resto] = texto.split('.').map(Number);
  const saida = [40 * a! + b!];
  for (const n of resto) {
    const g: number[] = [n & 0x7f];
    for (let x = n >>> 7; x > 0; x >>>= 7) g.unshift(0x80 | (x & 0x7f));
    saida.push(...g);
  }
  return tlv(0x06, Buffer.from(saida));
}

function tempo(d: Date): Buffer {
  const s = d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'; // AAAAMMDDHHMMSSZ
  return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(s.slice(2))) : tlv(0x18, Buffer.from(s));
}

const nome = (cn: string) => seq(conjunto(seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(cn, 'utf8')))));
const extensao = (id: string, valor: Buffer, critica = false) => seq(oid(id), ...(critica ? [VERDADEIRO] : []), octetos(valor));
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));

interface Emissao {
  sujeito: string;
  emissor: string;
  chavePublica: KeyObject;
  chaveEmissor: KeyObject;
  idEmissor: Buffer;
  ca: boolean;
  uso?: 'servidor' | 'cliente';
  nomes?: string[];
  dias: number;
}

function emitir(e: Emissao): { pem: string; id: Buffer } {
  const spki = e.chavePublica.export({ type: 'spki', format: 'der' });
  const id = createHash('sha1').update(spki).digest();
  const serie = randomBytes(16);
  serie[0] = (serie[0]! & 0x7f) | 0x40;
  const agora = Date.now();
  const extensoes = [
    extensao('2.5.29.19', e.ca ? seq(VERDADEIRO) : seq(), true), // basicConstraints
    // keyUsage: CA = keyCertSign + cRLSign; servidor = digitalSignature
    extensao('2.5.29.15', e.ca ? bits(Buffer.from([0x06]), 1) : bits(Buffer.from([0x80]), 7), true),
    extensao('2.5.29.14', octetos(id)), // subjectKeyIdentifier
    extensao('2.5.29.35', seq(tlv(0x80, e.idEmissor))), // authorityKeyIdentifier
  ];
  if (!e.ca) {
    // extKeyUsage: serverAuth ou clientAuth
    extensoes.push(extensao('2.5.29.37', seq(oid(e.uso === 'cliente' ? '1.3.6.1.5.5.7.3.2' : '1.3.6.1.5.5.7.3.1'))));
    const san = (e.uso === 'cliente' ? [] : (e.nomes ?? [])).map((n) => {
      const v = isIP(n);
      if (v === 4) return tlv(0x87, Buffer.from(n.split('.').map(Number)));
      if (v === 6) throw new RangeError(`IPv6 no certificado do mock ainda não é suportado: ${n}`);
      return tlv(0x82, Buffer.from(n, 'ascii'));
    });
    if (san.length) extensoes.push(extensao('2.5.29.17', seq(...san))); // subjectAltName
  }
  const tbs = seq(
    explicito(0, inteiro(Buffer.from([2]))), // v3
    inteiro(serie),
    ECDSA_SHA256,
    nome(e.emissor),
    seq(tempo(new Date(agora - 86_400_000)), tempo(new Date(agora + e.dias * 86_400_000))),
    nome(e.sujeito),
    spki,
    explicito(3, seq(...extensoes)),
  );
  const der = seq(tbs, ECDSA_SHA256, bits(sign('sha256', tbs, e.chaveEmissor)));
  const b64 = der.toString('base64').replace(/.{64}/g, '$&\n').replace(/\n$/, '');
  return { pem: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`, id };
}

export interface CertificadosMock {
  /** CA a confiar no cliente (`criarClienteSefin({ ca })`), em PEM. */
  ca: string;
  /** Chave e certificado do servidor, em PEM. */
  key: string;
  cert: string;
}

/**
 * Gera uma CA e um certificado para os nomes dados (padrão: localhost e
 * 127.0.0.1). Válidos por `dias` (padrão 365). Chaves EC P-256.
 *
 * Com `uso: 'cliente'`, o certificado é de cliente TLS e o primeiro nome vira
 * o CN: no formato ICP-Brasil ("EMPRESA:12345678000195"), o mock lê dele o
 * CNPJ do contribuinte. Serve para testar com `caClientes`.
 */
export function gerarCertificados(nomes: string[] = ['localhost', '127.0.0.1'], dias = 365, uso: 'servidor' | 'cliente' = 'servidor'): CertificadosMock {
  const ca = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const srv = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const raiz = emitir({ sujeito: 'nfse-lite mock CA', emissor: 'nfse-lite mock CA', chavePublica: ca.publicKey, chaveEmissor: ca.privateKey, idEmissor: Buffer.alloc(0), ca: true, dias });
  // A CA se identifica pelo próprio SKI no AKI.
  const raizFinal = emitir({ sujeito: 'nfse-lite mock CA', emissor: 'nfse-lite mock CA', chavePublica: ca.publicKey, chaveEmissor: ca.privateKey, idEmissor: raiz.id, ca: true, dias });
  const servidor = emitir({ sujeito: nomes[0] ?? 'localhost', emissor: 'nfse-lite mock CA', chavePublica: srv.publicKey, chaveEmissor: ca.privateKey, idEmissor: raizFinal.id, ca: false, uso, nomes, dias });
  return { ca: raizFinal.pem, key: srv.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, cert: servidor.pem };
}

export interface AssinanteMock {
  /** AC que emite o certificado de assinatura (PEM): o cliente a passa em `assinatura.raizes`. */
  ca: string;
  chavePrivada: KeyObject;
  /** Certificado do signatário em base64 (DER), como vai na KeyInfo. */
  certificadoB64: string;
}

/**
 * AC própria e certificado RSA-2048 para assinar o que o mock devolve, como a
 * SEFIN assina com o certificado da AC SERPRO. O CN não imita o da SEFIN: o
 * cliente aceita o mock só quando confia explicitamente nesta AC.
 */
export function gerarAssinante(dias = 365): AssinanteMock {
  const ca = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sujeito = 'nfse-lite mock AC de assinatura';
  const pre = emitir({ sujeito, emissor: sujeito, chavePublica: ca.publicKey, chaveEmissor: ca.privateKey, idEmissor: Buffer.alloc(0), ca: true, dias });
  const raiz = emitir({ sujeito, emissor: sujeito, chavePublica: ca.publicKey, chaveEmissor: ca.privateKey, idEmissor: pre.id, ca: true, dias });
  const folha = emitir({ sujeito: 'nfse-lite mock assinatura', emissor: sujeito, chavePublica: rsa.publicKey, chaveEmissor: ca.privateKey, idEmissor: raiz.id, ca: false, uso: 'cliente', dias });
  return { ca: raiz.pem, chavePrivada: rsa.privateKey, certificadoB64: folha.pem.replace(/-----[^-]+-----|\s/g, '') };
}
