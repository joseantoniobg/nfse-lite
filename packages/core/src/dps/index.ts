/**
 * DPS e pedido de registro de evento: objeto tipado -> XML validado e assinado.
 * O leiaute é escolhido pela versão; o descritor de cada versão só é carregado
 * quando usado.
 */
import type { SchemaDef } from '../schema/model.ts';
import { elementoAssinado, serializarElemento } from '../schema/serialize.ts';
import { assinarDocumento, type AlgoritmoAssinatura, type Assinante } from '../sign/xmldsig.ts';
import type * as V101 from '../schema/generated/v1_01.types.ts';
import type * as V102 from '../schema/generated/v1_02.types.ts';

export type { ErroLeiaute, RegraLeiaute } from '../schema/serialize.ts';
export { ErroValidacao } from '../schema/serialize.ts';
export type { V101, V102 };

/**
 * Versão do leiaute. Na produção, a 1.01 (NT 004 + NT 007) é recebida em
 * `/SefinNacional` e a 1.02 (NT 009) em `/v2`.
 */
export type VersaoLeiaute = '1.01' | '1.02';

export interface Leiautes {
  '1.01': { infDPS: V101.TCInfDPS; infPedReg: V101.TCInfPedReg };
  '1.02': { infDPS: V102.TCInfDPS; infPedReg: V102.TCInfPedReg };
}

const carregados = new Map<VersaoLeiaute, Promise<SchemaDef>>();

/** Descritor do leiaute (carregado sob demanda e guardado). */
export function leiaute(versao: VersaoLeiaute): Promise<SchemaDef> {
  let p = carregados.get(versao);
  if (!p) {
    p =
      versao === '1.01'
        ? import('../schema/generated/v1_01.schema.ts').then((m) => m.schema)
        : versao === '1.02'
          ? import('../schema/generated/v1_02.schema.ts').then((m) => m.schema)
          : Promise.reject(new RangeError(`versão de leiaute desconhecida: ${String(versao)}`));
    carregados.set(versao, p);
  }
  return p;
}

export interface OpcoesAssinatura {
  certificado: Assinante;
  /**
   * Padrão: sha256. A SEFIN aceita os dois; o Emissor Nacional usa sha1, que só
   * vale por compatibilidade explícita (SHA-1 tem colisões práticas).
   */
  algoritmo?: AlgoritmoAssinatura;
}

async function documento(versao: VersaoLeiaute, raiz: 'DPS' | 'pedRegEvento', valor: unknown, opcoes: OpcoesAssinatura): Promise<string> {
  const schema = await leiaute(versao);
  const { nome, tipo } = elementoAssinado(schema, raiz);
  const elemento = serializarElemento(schema, nome, tipo, valor);
  return assinarDocumento({ raiz, namespace: schema.ns, atributos: { versao }, elemento }, opcoes.certificado, opcoes.algoritmo);
}

/** Valida a infDPS contra o leiaute, monta a DPS e assina. Lança ErroValidacao. */
export function gerarDps<V extends VersaoLeiaute>(versao: V, infDPS: Leiautes[V]['infDPS'], opcoes: OpcoesAssinatura): Promise<string> {
  return documento(versao, 'DPS', infDPS, opcoes);
}

/** Idem, para o pedido de registro de evento (cancelamento, substituição...). */
export function gerarPedidoEvento<V extends VersaoLeiaute>(
  versao: V,
  infPedReg: Leiautes[V]['infPedReg'],
  opcoes: OpcoesAssinatura,
): Promise<string> {
  return documento(versao, 'pedRegEvento', infPedReg, opcoes);
}

export { idDps } from './id.ts';
