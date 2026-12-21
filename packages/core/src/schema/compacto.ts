import { brotliDecompressSync } from 'node:zlib';

/**
 * Dados gerados guardados como JSON comprimido (Brotli, base64): os
 * descritores de leiaute e o catálogo de erros. Ocupam ~1/4 do JSON no pacote;
 * descomprimir e ler custa ~0,1 ms, uma vez por processo.
 */
export function lerCompacto<T>(dados: string): T {
  return JSON.parse(brotliDecompressSync(Buffer.from(dados, 'base64')).toString('utf8')) as T;
}
