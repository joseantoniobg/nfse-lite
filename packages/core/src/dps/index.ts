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
  /** Padrão: sha1, como o Emissor Nacional. A SEFIN aceita os dois. */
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

/**
 * Id da DPS (45 posições): "DPS" + município de emissão (7) + tipo de
 * inscrição (1 = CPF, 2 = CNPJ) + inscrição (14) + série (5) + número (15).
 */
export function idDps(p: { municipio: string; inscricao: string; serie: string | number; numero: string | number }): string {
  const inscricao = p.inscricao.replace(/\D/g, '');
  if (!/^\d{7}$/.test(p.municipio)) throw new RangeError('município deve ser o código IBGE de 7 dígitos');
  if (inscricao.length !== 11 && inscricao.length !== 14) throw new RangeError('inscrição deve ser um CPF (11) ou CNPJ (14)');
  const serie = String(p.serie);
  const numero = String(p.numero);
  if (!/^\d{1,5}$/.test(serie)) throw new RangeError('série deve ter de 1 a 5 dígitos');
  if (!/^\d{1,15}$/.test(numero)) throw new RangeError('número deve ter de 1 a 15 dígitos');
  return `DPS${p.municipio}${inscricao.length === 11 ? '1' : '2'}${inscricao.padStart(14, '0')}${serie.padStart(5, '0')}${numero.padStart(15, '0')}`;
}
