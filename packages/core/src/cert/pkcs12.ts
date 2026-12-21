/**
 * Leitor de PKCS#12 (.pfx/.p12) sobre node:crypto, sem node-forge.
 *
 * Cobre o que aparece em certificados A1 no Brasil:
 * - PBES2 + PBKDF2 (HMAC-SHA1/224/256/384/512) com AES-128/192/256-CBC ou 3DES-CBC
 *   (padrão do OpenSSL 3 e de exportações recentes);
 * - PBE do próprio PKCS#12: 3DES (2 e 3 chaves) e RC2-40/128 (.pfx antigos e Windows);
 * - MAC HMAC-SHA1/SHA-256/SHA-384/SHA-512, e arquivos sem MAC.
 */
import { createDecipheriv, createHmac, createPrivateKey, hash, pbkdf2Sync, timingSafeEqual, X509Certificate } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import * as der from './der.ts';

const OID = {
  data: '1.2.840.113549.1.7.1',
  encryptedData: '1.2.840.113549.1.7.6',
  keyBag: '1.2.840.113549.1.12.10.1.1',
  shroudedKeyBag: '1.2.840.113549.1.12.10.1.2',
  certBag: '1.2.840.113549.1.12.10.1.3',
  safeContentsBag: '1.2.840.113549.1.12.10.1.6',
  x509Certificate: '1.2.840.113549.1.9.22.1',
  localKeyId: '1.2.840.113549.1.9.21',
  pbes2: '1.2.840.113549.1.5.13',
  pbkdf2: '1.2.840.113549.1.5.12',
} as const;

const DIGEST_BY_OID: Record<string, { name: string; u: number; v: number }> = {
  '1.3.14.3.2.26': { name: 'sha1', u: 20, v: 64 },
  '2.16.840.1.101.3.4.2.4': { name: 'sha224', u: 28, v: 64 },
  '2.16.840.1.101.3.4.2.1': { name: 'sha256', u: 32, v: 64 },
  '2.16.840.1.101.3.4.2.2': { name: 'sha384', u: 48, v: 128 },
  '2.16.840.1.101.3.4.2.3': { name: 'sha512', u: 64, v: 128 },
};

const PRF_BY_OID: Record<string, string> = {
  '1.2.840.113549.2.7': 'sha1',
  '1.2.840.113549.2.8': 'sha224',
  '1.2.840.113549.2.9': 'sha256',
  '1.2.840.113549.2.10': 'sha384',
  '1.2.840.113549.2.11': 'sha512',
};

const PBES2_CIPHERS: Record<string, { name: string; keyLen: number }> = {
  '2.16.840.1.101.3.4.1.2': { name: 'aes-128-cbc', keyLen: 16 },
  '2.16.840.1.101.3.4.1.22': { name: 'aes-192-cbc', keyLen: 24 },
  '2.16.840.1.101.3.4.1.42': { name: 'aes-256-cbc', keyLen: 32 },
  '1.2.840.113549.3.7': { name: 'des-ede3-cbc', keyLen: 24 },
};

type Pkcs12Pbe = { cipher: 'des-ede3-cbc' | 'des-ede-cbc' | 'rc2'; keyLen: number; rc2Bits?: number };
const PKCS12_PBE: Record<string, Pkcs12Pbe> = {
  '1.2.840.113549.1.12.1.3': { cipher: 'des-ede3-cbc', keyLen: 24 },
  '1.2.840.113549.1.12.1.4': { cipher: 'des-ede-cbc', keyLen: 16 },
  '1.2.840.113549.1.12.1.5': { cipher: 'rc2', keyLen: 16, rc2Bits: 128 },
  '1.2.840.113549.1.12.1.6': { cipher: 'rc2', keyLen: 5, rc2Bits: 40 },
};

export type Pkcs12ErrorCode =
  | 'formato_invalido'
  | 'senha_incorreta'
  | 'algoritmo_nao_suportado'
  | 'chave_ausente'
  | 'certificado_ausente';

export class Pkcs12Error extends Error {
  override readonly name = 'Pkcs12Error';
  readonly code: Pkcs12ErrorCode;
  constructor(code: Pkcs12ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}

export interface Pkcs12Contents {
  privateKey: KeyObject;
  /** Certificado que corresponde à chave privada. */
  certificate: X509Certificate;
  /** Demais certificados do arquivo (cadeia), na ordem em que aparecem. */
  chain: X509Certificate[];
}

/** RC2 só é carregado se o arquivo usar RC2. */
type Rc2Decrypt = (key: Uint8Array, bits: number, iv: Uint8Array, data: Uint8Array) => Uint8Array;
let rc2: Rc2Decrypt | undefined;
async function loadRc2(): Promise<Rc2Decrypt> {
  rc2 ??= (await import('./rc2.ts')).rc2CbcDecrypt;
  return rc2;
}

/** Senha como BMPString (UTF-16BE) com terminador, como manda o PKCS#12. */
function bmpPassword(password: string): Uint8Array {
  const out = new Uint8Array(password.length * 2 + 2);
  for (let i = 0; i < password.length; i++) {
    const c = password.charCodeAt(i);
    out[2 * i] = c >> 8;
    out[2 * i + 1] = c & 0xff;
  }
  return out;
}

/** KDF do PKCS#12 (RFC 7292, apêndice B.2). id: 1 = chave, 2 = IV, 3 = MAC. */
export function pkcs12Kdf(
  digest: { name: string; u: number; v: number },
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  id: 1 | 2 | 3,
  n: number,
): Uint8Array {
  const { name, u, v } = digest;
  const fill = (src: Uint8Array) => {
    if (src.length === 0) return new Uint8Array(0);
    const out = new Uint8Array(v * Math.ceil(src.length / v));
    for (let i = 0; i < out.length; i++) out[i] = src[i % src.length]!;
    return out;
  };
  const d = new Uint8Array(v).fill(id);
  const i = der.concat([fill(salt), fill(password)]);
  const result = new Uint8Array(Math.ceil(n / u) * u);
  const block = new Uint8Array(v + i.length);
  block.set(d);
  for (let c = 0; c * u < n; c++) {
    block.set(i, v);
    let a: Uint8Array = hash(name, block, 'buffer');
    for (let r = 1; r < iterations; r++) a = hash(name, a, 'buffer');
    result.set(a, c * u);
    if ((c + 1) * u >= n) break;
    // I_j = (I_j + B + 1) mod 2^(8v), com B = A repetido até v bytes.
    for (let j = 0; j < i.length; j += v) {
      let carry = 1;
      for (let k = v - 1; k >= 0; k--) {
        const sum = i[j + k]! + a[k % u]! + carry;
        i[j + k] = sum & 0xff;
        carry = sum >> 8;
      }
    }
  }
  return result.subarray(0, n);
}

function algorithm(node: der.Node | undefined, what: string): { oid: string; params: der.Node | undefined } {
  const [o, params] = der.seq(node, what);
  return { oid: der.oid(o, what), params };
}

function decipher(name: string, key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array {
  const d = createDecipheriv(name, key, iv);
  return der.concat([d.update(data), d.final()]);
}

async function decrypt(alg: der.Node | undefined, data: Uint8Array, password: string): Promise<Uint8Array> {
  const { oid, params } = algorithm(alg, 'algoritmo de cifra');
  try {
    if (oid === OID.pbes2) {
      const [kdfNode, schemeNode] = der.seq(params, 'PBES2');
      const kdf = algorithm(kdfNode, 'PBES2 KDF');
      if (kdf.oid !== OID.pbkdf2) throw new Pkcs12Error('algoritmo_nao_suportado', `KDF ${kdf.oid} não suportado`);
      const [saltNode, iterNode, ...rest] = der.seq(kdf.params, 'PBKDF2');
      const salt = der.octets(saltNode, 'salt PBKDF2');
      const iterations = der.integer(iterNode, 'iterações PBKDF2');
      let keyLen: number | undefined;
      let prf = 'sha1';
      for (const n of rest) {
        if (n.tag === der.TAG.INTEGER) keyLen = der.integer(n);
        else if (n.tag === der.TAG.SEQUENCE) {
          const p = algorithm(n, 'PRF').oid;
          const name = PRF_BY_OID[p];
          if (!name) throw new Pkcs12Error('algoritmo_nao_suportado', `PRF ${p} não suportada`);
          prf = name;
        }
      }
      const scheme = algorithm(schemeNode, 'PBES2 cifra');
      const cipher = PBES2_CIPHERS[scheme.oid];
      if (!cipher) throw new Pkcs12Error('algoritmo_nao_suportado', `cifra ${scheme.oid} não suportada`);
      const iv = der.octets(scheme.params, 'IV');
      // PBES2 usa a senha em UTF-8 (RFC 8018), não em BMPString.
      const key = pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, keyLen ?? cipher.keyLen, prf);
      return decipher(cipher.name, key, iv, data);
    }
    const pbe = PKCS12_PBE[oid];
    if (!pbe) throw new Pkcs12Error('algoritmo_nao_suportado', `algoritmo ${oid} não suportado`);
    const [saltNode, iterNode] = der.seq(params, 'parâmetros PBE');
    const salt = der.octets(saltNode, 'salt PBE');
    const iterations = der.integer(iterNode, 'iterações PBE');
    const sha1 = DIGEST_BY_OID['1.3.14.3.2.26']!;
    const pw = bmpPassword(password);
    const key = pkcs12Kdf(sha1, pw, salt, iterations, 1, pbe.keyLen);
    const iv = pkcs12Kdf(sha1, pw, salt, iterations, 2, 8);
    if (pbe.cipher === 'rc2') return (await loadRc2())(key, pbe.rc2Bits!, iv, data);
    return decipher(pbe.cipher, key, iv, data);
  } catch (err) {
    if (err instanceof Pkcs12Error) throw err;
    // Preenchimento inválido depois de decifrar quase sempre é senha errada.
    throw new Pkcs12Error('senha_incorreta', 'senha incorreta ou arquivo corrompido', { cause: err });
  }
}

function verifyMac(macData: der.Node, authSafe: Uint8Array, password: string): void {
  const [digestInfo, saltNode, iterNode] = der.seq(macData, 'MacData');
  const [algNode, digestNode] = der.seq(digestInfo, 'DigestInfo');
  const alg = algorithm(algNode, 'algoritmo do MAC').oid;
  const digest = DIGEST_BY_OID[alg];
  if (!digest) throw new Pkcs12Error('algoritmo_nao_suportado', `MAC ${alg} não suportado`);
  const expected = der.octets(digestNode, 'MAC');
  const salt = der.octets(saltNode, 'salt do MAC');
  const iterations = iterNode ? der.integer(iterNode, 'iterações do MAC') : 1;
  // Senha vazia: alguns geradores usam "" com terminador, outros sem nada.
  const candidates = password === '' ? [bmpPassword(''), new Uint8Array(0)] : [bmpPassword(password)];
  for (const pw of candidates) {
    const key = pkcs12Kdf(digest, pw, salt, iterations, 3, digest.u);
    const mac = createHmac(digest.name, key).update(authSafe).digest();
    if (mac.length === expected.length && timingSafeEqual(mac, expected)) return;
  }
  throw new Pkcs12Error('senha_incorreta', 'senha incorreta (MAC não confere)');
}

interface Bag {
  kind: 'key' | 'cert';
  der: Uint8Array;
  localKeyId?: string;
}

async function readSafeContents(buf: Uint8Array, password: string, out: Bag[]): Promise<void> {
  for (const bagNode of der.seq(der.parse(buf), 'SafeContents')) {
    const [idNode, valueWrapper, attrsNode] = der.seq(bagNode, 'SafeBag');
    const bagId = der.oid(idNode, 'tipo do SafeBag');
    if (!der.isContext(valueWrapper, 0)) throw new Pkcs12Error('formato_invalido', 'SafeBag sem valor');
    const value = der.children(valueWrapper)[0];
    let localKeyId: string | undefined;
    if (attrsNode) {
      for (const attr of der.children(der.expect(attrsNode, der.TAG.SET, 'atributos'))) {
        const [aId, aValues] = der.seq(attr, 'atributo');
        if (der.oid(aId) === OID.localKeyId) {
          const first = der.children(der.expect(aValues, der.TAG.SET, 'valores'))[0];
          localKeyId = Buffer.from(der.octets(first, 'localKeyId')).toString('hex');
        }
      }
    }
    const meta = localKeyId === undefined ? {} : { localKeyId };
    switch (bagId) {
      case OID.keyBag:
        out.push({ kind: 'key', der: der.raw(der.expect(value, der.TAG.SEQUENCE, 'PrivateKeyInfo')), ...meta });
        break;
      case OID.shroudedKeyBag: {
        const [alg, enc] = der.seq(value, 'EncryptedPrivateKeyInfo');
        out.push({ kind: 'key', der: await decrypt(alg, der.octets(enc, 'chave cifrada'), password), ...meta });
        break;
      }
      case OID.certBag: {
        const [typeNode, certWrapper] = der.seq(value, 'CertBag');
        if (der.oid(typeNode) !== OID.x509Certificate) break; // SDSI e outros: ignorados
        if (!der.isContext(certWrapper, 0)) throw new Pkcs12Error('formato_invalido', 'CertBag sem certificado');
        out.push({ kind: 'cert', der: der.octets(der.children(certWrapper)[0], 'certificado'), ...meta });
        break;
      }
      case OID.safeContentsBag:
        await readSafeContents(der.raw(value!), password, out);
        break;
      default:
        break; // CRL e segredos: não interessam aqui
    }
  }
}

/**
 * Abre um .pfx/.p12. Confere o MAC (quando houver), decifra a chave e devolve
 * o certificado que corresponde a ela, mais a cadeia.
 */
export async function readPkcs12(pfx: Uint8Array, password: string): Promise<Pkcs12Contents> {
  const bags: Bag[] = [];
  try {
    const [versionNode, authSafeInfo, macData] = der.seq(der.parse(pfx), 'PFX');
    if (der.integer(versionNode, 'versão do PFX') !== 3) throw new Pkcs12Error('formato_invalido', 'versão de PFX não suportada');
    const [typeNode, contentWrapper] = der.seq(authSafeInfo, 'authSafe');
    if (der.oid(typeNode) !== OID.data) {
      throw new Pkcs12Error('algoritmo_nao_suportado', 'PFX com integridade por chave pública não é suportado');
    }
    if (!der.isContext(contentWrapper, 0)) throw new Pkcs12Error('formato_invalido', 'authSafe sem conteúdo');
    const authSafe = der.octets(der.children(contentWrapper)[0], 'authSafe');
    if (macData) verifyMac(macData, authSafe, password);

    for (const info of der.seq(der.parse(authSafe), 'AuthenticatedSafe')) {
      const [ctNode, wrapper] = der.seq(info, 'ContentInfo');
      const ct = der.oid(ctNode);
      if (!der.isContext(wrapper, 0)) throw new Pkcs12Error('formato_invalido', 'ContentInfo sem conteúdo');
      const inner = der.children(wrapper)[0];
      if (ct === OID.data) {
        await readSafeContents(der.octets(inner, 'SafeContents'), password, bags);
      } else if (ct === OID.encryptedData) {
        const [, eci] = der.seq(inner, 'EncryptedData');
        const [, alg, encNode] = der.seq(eci, 'EncryptedContentInfo');
        if (!der.isContext(encNode, 0)) throw new Pkcs12Error('formato_invalido', 'EncryptedData sem conteúdo');
        await readSafeContents(await decrypt(alg, der.implicitOctets(encNode), password), password, bags);
      } else {
        throw new Pkcs12Error('algoritmo_nao_suportado', `ContentInfo ${ct} não suportado`);
      }
    }
  } catch (err) {
    if (err instanceof Pkcs12Error) throw err;
    throw new Pkcs12Error('formato_invalido', 'arquivo não é um PKCS#12 válido', { cause: err });
  }

  const keys = bags.filter((b) => b.kind === 'key');
  const certs = bags.filter((b) => b.kind === 'cert');
  if (keys.length === 0) throw new Pkcs12Error('chave_ausente', 'o arquivo não contém chave privada');
  if (certs.length === 0) throw new Pkcs12Error('certificado_ausente', 'o arquivo não contém certificado');

  const keyBag = keys[0]!;
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey({ key: Buffer.from(keyBag.der), format: 'der', type: 'pkcs8' });
  } catch (err) {
    throw new Pkcs12Error('senha_incorreta', 'chave privada ilegível (senha incorreta?)', { cause: err });
  }
  const x509 = certs.map((c) => ({ bag: c, cert: new X509Certificate(Buffer.from(c.der)) }));
  // Primeiro pelo localKeyId; se não houver, pela chave pública.
  const leaf =
    x509.find((c) => keyBag.localKeyId !== undefined && c.bag.localKeyId === keyBag.localKeyId) ??
    x509.find((c) => c.cert.checkPrivateKey(privateKey));
  if (!leaf) throw new Pkcs12Error('certificado_ausente', 'nenhum certificado corresponde à chave privada');
  return { privateKey, certificate: leaf.cert, chain: x509.filter((c) => c !== leaf).map((c) => c.cert) };
}
