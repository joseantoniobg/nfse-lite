/**
 * O que cada adaptador (adaptadores/<nome>/adaptador.mjs) exporta. Cada um usa
 * só a API pública do seu SDK, instalado do npm numa versão fixa, no seu próprio
 * node_modules. Os concorrentes podem abrir PR corrigindo o próprio adaptador.
 */
export interface Escopo {
  /** Valida a DPS contra o XSD antes de assinar (e com o quê). */
  validaXsd: string | false;
  /** Traz geração de PDF (DANFSe) no pacote. */
  pdf: boolean;
  /** Leiaute da DPS que o SDK gera. */
  leiaute: string;
  /** Observações que o leitor precisa para comparar (o que o SDK faz a mais ou a menos). */
  notas?: string;
}

export interface Dados {
  /** Número da DPS (cada emissão usa um novo). */
  numero: number;
}

export interface Cliente {
  /** Emite a DPS de número n e devolve a chave de acesso. */
  emitir(n: number): Promise<string>;
  /** Consulta a NFS-e e devolve o XML. */
  consultar(chave: string): Promise<string>;
  /** Cancela (evento 101101). */
  cancelar(chave: string): Promise<void>;
  fechar(): Promise<void> | void;
}

export interface Adaptador {
  nome: string;
  /** Versão instalada do SDK (lida do package.json dele). */
  versao(): Promise<string>;
  escopo: Escopo;
  /** Lê o .pfx. Devolve o contexto usado nas outras chamadas. */
  carregar(pfx: Buffer, senha: string): Promise<unknown>;
  /** Monta, assina e compacta (gzip + base64) a DPS de número n, sem enviar. */
  dps(ctx: unknown, n: number): Promise<string>;
  /** Cliente apontado para o mock (url base e CA do servidor em PEM). Ausente se o SDK não aceita outro endereço. */
  cliente?(ctx: unknown, alvo: { url: string; ca: string }): Promise<Cliente>;
}
