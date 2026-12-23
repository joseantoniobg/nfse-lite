/**
 * Model Context Protocol (MCP) sobre stdio, sem dependências: JSON-RPC 2.0,
 * uma mensagem por linha. Só o lado do servidor e só ferramentas (`tools`).
 *
 * Atende as duas gerações do protocolo no mesmo processo:
 *
 * - **Atual (2026-07-28), sem estado.** Não há `initialize`: cada requisição
 *   traz a versão e as capacidades do cliente em `_meta`, e o servidor se
 *   descreve em `server/discover`.
 * - **Anteriores (2025-11-25 a 2024-11-05).** O cliente abre com `initialize`,
 *   e as requisições seguintes não trazem `_meta` de protocolo.
 *
 * Quem decide a geração é cada requisição: com a versão em `_meta`, é a atual;
 * sem ela, só vale depois de um `initialize`.
 */
import { StringDecoder } from 'node:string_decoder';
import { validar, type EsquemaObjeto } from './esquema.ts';

export const VERSAO_ATUAL = '2026-07-28';
/** Versões com `initialize`, da mais nova para a mais antiga. */
export const VERSOES_ANTERIORES = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const VERSOES = [VERSAO_ATUAL, ...VERSOES_ANTERIORES] as const;

const META = 'io.modelcontextprotocol/';

/** Códigos de erro do JSON-RPC 2.0 e do MCP. */
export const CODIGO = {
  jsonInvalido: -32700,
  requisicaoInvalida: -32600,
  metodoDesconhecido: -32601,
  parametrosInvalidos: -32602,
  erroInterno: -32603,
  versaoNaoSuportada: -32022,
} as const;

/** Linha mais longa aceita na entrada (1 MiB). As chamadas deste servidor cabem em poucos KB. */
export const LIMITE_DA_LINHA = 1024 * 1024;
/** Mensagens num lote (só a versão 2025-03-26 tem lotes). */
const LIMITE_DO_LOTE = 32;
/** Requisições em andamento ao mesmo tempo; acima disso, o servidor recusa em vez de acumular. */
const LIMITE_EM_ANDAMENTO = 64;

export interface ResultadoFerramenta {
  /** Texto para o modelo. Padrão: o JSON de `estruturado`. */
  texto?: string;
  /** Resultado em JSON (`structuredContent`). */
  estruturado?: Record<string, unknown>;
  /** A ferramenta rodou e falhou de um jeito que o modelo pode corrigir (`isError`). */
  erro?: boolean;
}

export interface Ferramenta {
  name: string;
  title: string;
  description: string;
  inputSchema: EsquemaObjeto;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  executar(argumentos: Record<string, unknown>): Promise<ResultadoFerramenta>;
}

export interface OpcoesServidor {
  info: { name: string; title: string; version: string };
  /** Orientação para o modelo sobre como usar o servidor. */
  instrucoes: string;
  ferramentas: readonly Ferramenta[];
  /** Diagnóstico (vai para o stderr na CLI). Nunca recebe argumentos nem resultados de ferramenta. */
  log?: (mensagem: string) => void;
}

export interface ServidorMcp {
  /**
   * Trata uma linha da entrada e devolve a linha de resposta, ou `undefined`
   * quando não há o que responder (notificação, requisição cancelada).
   */
  receber(linha: string): Promise<string | undefined>;
}

type Id = string | number;
type Objeto = Record<string, unknown>;

const ehObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);
const ehId = (v: unknown): v is Id => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));

class ErroProtocolo extends Error {
  readonly code: number;
  readonly data: unknown;
  constructor(code: number, mensagem: string, data?: unknown) {
    super(mensagem);
    this.code = code;
    this.data = data;
  }
}

function erro(id: Id | undefined, code: number, message: string, data?: unknown): Objeto {
  return { jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data === undefined ? {} : { data }) } };
}

/** Texto vindo do cliente que entra numa mensagem de erro: cortado, para a resposta não crescer com a entrada. */
const citar = (v: string) => JSON.stringify(v.length > 80 ? `${v.slice(0, 80)}…` : v);

export function criarServidor(op: OpcoesServidor): ServidorMcp {
  const ferramentas = new Map(op.ferramentas.map((f) => [f.name, f]));
  if (ferramentas.size !== op.ferramentas.length) throw new Error('ferramentas com nome repetido');
  const lista = op.ferramentas.map((f) => ({ name: f.name, title: f.title, description: f.description, inputSchema: f.inputSchema, annotations: f.annotations }));
  const capacidades = { tools: {} };
  /** Versão negociada no `initialize`, enquanto o processo viver. */
  let anterior: string | undefined;
  const emAndamento = new Map<Id, { cancelada: boolean }>();

  async function chamar(params: Objeto): Promise<Objeto> {
    const nome = params.name;
    if (typeof nome !== 'string') throw new ErroProtocolo(CODIGO.parametrosInvalidos, 'tools/call: falta o nome da ferramenta (name)');
    const ferramenta = ferramentas.get(nome);
    if (!ferramenta) throw new ErroProtocolo(CODIGO.parametrosInvalidos, `Ferramenta desconhecida: ${citar(nome)}`);
    const argumentos = params.arguments ?? {};
    if (!ehObjeto(argumentos)) throw new ErroProtocolo(CODIGO.parametrosInvalidos, 'tools/call: arguments deve ser um objeto');
    // Argumento fora do esquema é erro da ferramenta, não do protocolo: o modelo lê e corrige.
    const invalidos = validar(ferramenta.inputSchema, argumentos);
    if (invalidos.length) return { content: [{ type: 'text', text: `Argumentos inválidos:\n- ${invalidos.join('\n- ')}` }], isError: true };
    let r: ResultadoFerramenta;
    try {
      r = await ferramenta.executar(argumentos);
    } catch (e) {
      op.log?.(`ferramenta ${nome} falhou: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      return { content: [{ type: 'text', text: 'Erro interno ao executar a ferramenta. O detalhe está no log do servidor (stderr).' }], isError: true };
    }
    const texto = r.texto ?? JSON.stringify(r.estruturado ?? {});
    return {
      content: [{ type: 'text', text: texto }],
      ...(r.estruturado && !r.erro ? { structuredContent: r.estruturado } : {}),
      ...(r.erro ? { isError: true } : {}),
    };
  }

  function listar(params: Objeto): Objeto {
    // A lista cabe numa página: o servidor nunca emite cursor, então nenhum é válido.
    if (params.cursor !== undefined) throw new ErroProtocolo(CODIGO.parametrosInvalidos, 'tools/list: cursor inválido');
    return { tools: lista };
  }

  /** Requisição da versão atual: tudo o que o servidor precisa saber está nela. */
  async function atual(metodo: string, params: Objeto, meta: Objeto): Promise<Objeto> {
    const versao = meta[`${META}protocolVersion`];
    if (typeof versao !== 'string') throw new ErroProtocolo(CODIGO.parametrosInvalidos, `_meta "${META}protocolVersion" deve ser um texto`);
    if (versao !== VERSAO_ATUAL) {
      throw new ErroProtocolo(CODIGO.versaoNaoSuportada, 'Versão do protocolo não suportada', { supported: [...VERSOES], requested: versao.slice(0, 40) });
    }
    if (!ehObjeto(meta[`${META}clientCapabilities`])) {
      throw new ErroProtocolo(CODIGO.parametrosInvalidos, `falta o _meta "${META}clientCapabilities" (obrigatório em toda requisição)`);
    }
    const identidade = { _meta: { [`${META}serverInfo`]: op.info } };
    const cache = { ttlMs: 3_600_000, cacheScope: 'public' };
    switch (metodo) {
      case 'server/discover':
        return { resultType: 'complete', supportedVersions: [...VERSOES], capabilities: capacidades, instructions: op.instrucoes, ...cache, ...identidade };
      case 'tools/list':
        return { resultType: 'complete', ...listar(params), ...cache, ...identidade };
      case 'tools/call':
        return { resultType: 'complete', ...(await chamar(params)), ...identidade };
      default:
        throw new ErroProtocolo(CODIGO.metodoDesconhecido, `Método desconhecido: ${citar(metodo)}`);
    }
  }

  /** Requisição sem `_meta` de protocolo: das versões com `initialize`. */
  async function deAntes(metodo: string, params: Objeto): Promise<Objeto> {
    if (metodo === 'initialize') {
      const pedida = params.protocolVersion;
      if (typeof pedida !== 'string') throw new ErroProtocolo(CODIGO.parametrosInvalidos, 'initialize: falta protocolVersion');
      // A versão pedida, se o servidor a conhece; senão, a mais nova das que têm initialize.
      anterior = (VERSOES_ANTERIORES as readonly string[]).includes(pedida) ? pedida : VERSOES_ANTERIORES[0];
      return { protocolVersion: anterior, capabilities: capacidades, serverInfo: op.info, instructions: op.instrucoes };
    }
    if (metodo === 'ping') return {};
    if (!anterior) {
      throw new ErroProtocolo(
        CODIGO.parametrosInvalidos,
        `Requisição sem a versão do protocolo: envie o _meta "${META}protocolVersion" (${VERSAO_ATUAL}) ou comece por initialize (${VERSOES_ANTERIORES.join(', ')})`,
        { supported: [...VERSOES] },
      );
    }
    switch (metodo) {
      case 'tools/list':
        return listar(params);
      case 'tools/call':
        return chamar(params);
      default:
        throw new ErroProtocolo(CODIGO.metodoDesconhecido, `Método desconhecido: ${citar(metodo)}`);
    }
  }

  async function tratar(msg: unknown): Promise<Objeto | undefined> {
    if (!ehObjeto(msg) || msg.jsonrpc !== '2.0') return erro(undefined, CODIGO.requisicaoInvalida, 'Mensagem fora do JSON-RPC 2.0');
    const temId = Object.hasOwn(msg, 'id');
    if (typeof msg.method !== 'string') {
      // Resposta de um cliente a algo que este servidor nunca pede: ignora.
      if (Object.hasOwn(msg, 'result') || Object.hasOwn(msg, 'error')) return undefined;
      return erro(temId && ehId(msg.id) ? msg.id : undefined, CODIGO.requisicaoInvalida, 'Mensagem sem método');
    }
    const params = msg.params ?? {};
    if (!temId) {
      // Notificação: nunca tem resposta.
      if (msg.method === 'notifications/cancelled' && ehObjeto(params) && ehId(params.requestId)) {
        const alvo = emAndamento.get(params.requestId);
        if (alvo) alvo.cancelada = true;
      }
      return undefined;
    }
    if (!ehId(msg.id)) return erro(undefined, CODIGO.requisicaoInvalida, 'O id deve ser um texto ou um número');
    const id = msg.id;
    if (!ehObjeto(params)) return erro(id, CODIGO.parametrosInvalidos, 'params deve ser um objeto');
    if (emAndamento.has(id)) return erro(id, CODIGO.requisicaoInvalida, 'Já existe uma requisição em andamento com este id');
    if (emAndamento.size >= LIMITE_EM_ANDAMENTO) return erro(id, CODIGO.erroInterno, 'Servidor ocupado: há requisições demais em andamento');
    const estado = { cancelada: false };
    emAndamento.set(id, estado);
    let resposta: Objeto;
    try {
      const meta = params._meta;
      const result = ehObjeto(meta) && Object.hasOwn(meta, `${META}protocolVersion`) ? await atual(msg.method, params, meta) : await deAntes(msg.method, params);
      resposta = { jsonrpc: '2.0', id, result };
    } catch (e) {
      if (e instanceof ErroProtocolo) resposta = erro(id, e.code, e.message, e.data);
      else {
        op.log?.(`erro interno em ${citar(msg.method)}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
        resposta = erro(id, CODIGO.erroInterno, 'Erro interno do servidor');
      }
    } finally {
      emAndamento.delete(id);
    }
    // Requisição cancelada não recebe mais nenhuma mensagem.
    return estado.cancelada ? undefined : resposta;
  }

  return {
    async receber(linha) {
      let msg: unknown;
      try {
        msg = JSON.parse(linha);
      } catch {
        return JSON.stringify(erro(undefined, CODIGO.jsonInvalido, 'JSON inválido'));
      }
      if (!Array.isArray(msg)) {
        const r = await tratar(msg);
        return r && JSON.stringify(r);
      }
      // Lote: só existe na versão 2025-03-26, que obriga o servidor a aceitar.
      if (!msg.length || msg.length > LIMITE_DO_LOTE) {
        return JSON.stringify(erro(undefined, CODIGO.requisicaoInvalida, `Lote vazio ou com mais de ${LIMITE_DO_LOTE} mensagens`));
      }
      const respostas = (await Promise.all(msg.map(tratar))).filter((r) => r !== undefined);
      return respostas.length ? JSON.stringify(respostas) : undefined;
    },
  };
}

/**
 * Liga o servidor a um par de fluxos (na CLI, stdin e stdout): lê uma mensagem
 * por linha, responde uma por linha e termina quando a entrada fecha e as
 * requisições em andamento acabam. Na saída só vão mensagens do protocolo.
 */
export function servir(
  servidor: ServidorMcp,
  entrada: NodeJS.ReadableStream,
  saida: NodeJS.WritableStream,
  opcoes: { limiteDaLinha?: number; log?: (mensagem: string) => void } = {},
): Promise<void> {
  const limite = opcoes.limiteDaLinha ?? LIMITE_DA_LINHA;
  const decodificador = new StringDecoder('utf8');
  const pendentes = new Set<Promise<void>>();
  let resto = '';
  let descartando = false;
  let saidaAberta = true;
  let represada = false;

  const escrever = (linha: string) => {
    if (!saidaAberta || saida.write(`${linha}\n`) || represada) return;
    // O cliente não está lendo as respostas: para de ler pedidos até a saída esvaziar,
    // em vez de acumular respostas na memória.
    represada = true;
    entrada.pause();
    saida.once('drain', () => {
      represada = false;
      entrada.resume();
    });
  };
  const despachar = (linha: string) => {
    const texto = linha.endsWith('\r') ? linha.slice(0, -1) : linha;
    if (!texto.trim()) return;
    const p: Promise<void> = servidor
      .receber(texto)
      .then((r) => {
        if (r !== undefined) escrever(r);
      })
      .catch((e: unknown) => opcoes.log?.(`falha ao tratar a mensagem: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => pendentes.delete(p));
    pendentes.add(p);
  };
  const consumir = (pedaco: string) => {
    let texto = pedaco;
    for (;;) {
      const fim = texto.indexOf('\n');
      if (descartando) {
        // O resto de uma linha grande demais: joga fora até o fim dela.
        if (fim < 0) return;
        descartando = false;
        texto = texto.slice(fim + 1);
        continue;
      }
      if (fim < 0) {
        resto += texto;
        if (resto.length > limite) {
          resto = '';
          descartando = true;
          escrever(JSON.stringify(erro(undefined, CODIGO.requisicaoInvalida, `Mensagem maior que o limite de ${limite} caracteres`)));
        }
        return;
      }
      const linha = resto + texto.slice(0, fim);
      resto = '';
      texto = texto.slice(fim + 1);
      if (linha.length > limite) escrever(JSON.stringify(erro(undefined, CODIGO.requisicaoInvalida, `Mensagem maior que o limite de ${limite} caracteres`)));
      else despachar(linha);
    }
  };

  return new Promise<void>((resolve) => {
    let encerrado = false;
    const encerrar = async () => {
      if (encerrado) return;
      encerrado = true;
      await Promise.allSettled([...pendentes]);
      resolve();
    };
    saida.on('error', (e: Error) => {
      // O cliente fechou a leitura (EPIPE): não há mais a quem responder.
      saidaAberta = false;
      entrada.pause();
      opcoes.log?.(`saída fechada: ${e.message}`);
      void encerrar();
    });
    entrada.on('data', (dado: Buffer | string) => consumir(typeof dado === 'string' ? dado : decodificador.write(dado)));
    entrada.on('end', () => {
      const final = resto + decodificador.end();
      resto = '';
      if (!descartando && final.trim()) despachar(final);
      void encerrar();
    });
    entrada.on('error', (e: Error) => {
      opcoes.log?.(`entrada com erro: ${e.message}`);
      void encerrar();
    });
  });
}
