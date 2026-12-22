/**
 * Cliente da SEFIN Nacional: emissão (idempotente), consultas e eventos.
 */
import { setTimeout as esperar } from 'node:timers/promises';
import { campo, ErroAssinatura, ErroComunicacao, ErroSefin, mensagens, texto, type MensagemSefin } from './erros.ts';
import { compactar, criarTransporte, descompactar, type RespostaHttp, type Transporte } from './http.ts';
import { AssinaturaInvalida, criarConferencia, type OpcoesAssinatura } from '../sign/confianca.ts';
import { chaveDoId, idDoElemento, marcacaoSimples, ocorrencias } from '../xml/id.ts';

export { ErroAssinatura, ErroComunicacao, ErroSefin, type MensagemSefin } from './erros.ts';
export type { CertificadoConfiavel, OpcoesAssinatura } from '../sign/confianca.ts';
export type { BuscarRevogacao, FonteRevogacao, OpcoesRevogacao } from '../sign/revogacao.ts';
export { compactar, descompactar } from './http.ts';

export type Ambiente = 'producao' | 'producaoRestrita';

/**
 * Endereços por ambiente e versão do leiaute. Na produção, a 1.02 (NT 009)
 * tem endereço próprio; a produção restrita recebe as duas no mesmo.
 */
export const ENDERECOS: Record<Ambiente, Record<'1.01' | '1.02', string>> = {
  producao: { '1.01': 'https://sefin.nfse.gov.br/SefinNacional', '1.02': 'https://sefin.nfse.gov.br/v2' },
  producaoRestrita: {
    '1.01': 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
    '1.02': 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
  },
};

export interface OpcoesCliente {
  /** O certificado A1 (de `carregarCertificado`), ou chave e cadeia em PEM. */
  certificado: { paraTls(): { key: string; cert: string } } | { key: string; cert: string };
  ambiente: Ambiente;
  /** Versão do leiaute enviado. Padrão: 1.02. */
  versao?: '1.01' | '1.02';
  /** Endereço base explícito (ex.: um simulador). Tem precedência sobre ambiente/versão. */
  url?: string;
  /** AC extra a confiar (para simuladores com certificado próprio). */
  ca?: string | Buffer;
  /** Prazo de cada requisição, em ms. Padrão: 60 000. */
  timeoutMs?: number;
  /** Tamanho máximo do corpo das respostas, em bytes. Padrão: 10 MB. */
  limiteResposta?: number;
  /** Tentativas de emissão em falhas de comunicação. Padrão: 3. */
  tentativas?: number;
  /** Espera antes da tentativa n (1, 2...), em ms. Padrão: 1 s, 3 s, 9 s... */
  espera?: (tentativa: number) => number;
  /**
   * Conferência da assinatura da SEFIN nas NFS-e e nos eventos devolvidos.
   * Padrão: ligada, com a raiz ICP-Brasil v5 e as AC da SERPRO embutidas e
   * titular `*.nfse.gov.br`. Para um simulador, passe a AC de assinatura dele
   * em `raizes`; `false` desliga (a autenticidade passa a vir só do TLS).
   * Falha vira `ErroAssinatura`.
   */
  assinatura?: OpcoesAssinatura | false;
}

export interface Processamento {
  /** 1 = produção, 2 = produção restrita. */
  tipoAmbiente?: number;
  versaoAplicativo?: string;
  dataHoraProcessamento?: string;
}

export interface NfseEmitida extends Processamento {
  chaveAcesso: string;
  idDps: string;
  /**
   * XML da NFS-e gerada pela SEFIN (inclui a DPS assinada). O cliente confere
   * a chave, que a DPS dentro é a enviada e a assinatura da SEFIN.
   */
  nfseXml: string;
  alertas: MensagemSefin[];
  /**
   * true se a nota já existia e foi recuperada (resposta perdida numa
   * tentativa anterior, ou DPS reenviada). Ela é desta mesma DPS: o cliente
   * confere a assinatura da DPS dentro da NFS-e.
   */
  recuperada: boolean;
}

export interface Evento extends Processamento {
  /**
   * XML do evento gerado pela SEFIN. O cliente confere a estrutura (Id desta
   * chave, tipo e sequência; no registro, o pedido enviado dentro) e a
   * assinatura da SEFIN.
   */
  eventoXml: string;
  /** Só na consulta. */
  dataHoraRecebimento?: string;
  /**
   * Só no registro: true se o evento já estava registrado com este mesmo
   * pedido (resposta perdida numa tentativa anterior, ou pedido reenviado).
   */
  recuperado?: boolean;
}

export interface NfseSubstituta extends NfseEmitida {
  /** Chave da NFS-e substituída (o chSubstda da DPS). */
  substituida: string;
  /**
   * Evento de cancelamento por substituição (e105102) que a SEFIN registra
   * sozinha na nota substituída, já conferido: aponta para esta nota. null se
   * ainda não aparecer na consulta (consulte depois com consultarEvento).
   */
  evento: Evento | null;
}

export interface ClienteSefin {
  /**
   * Envia a DPS assinada e devolve a NFS-e. Idempotente: se a resposta se
   * perder (prazo, conexão, 5xx) ou a SEFIN disser que a DPS já existe
   * (E0014), recupera a nota por `GET /dps/{id}` em vez de duplicar.
   */
  emitir(dpsXml: string): Promise<NfseEmitida>;
  /**
   * Emite uma NFS-e substituta: a DPS traz o grupo subst (chSubstda, cMotivo,
   * xMotivo). A SEFIN gera a nova nota e registra sozinha o cancelamento por
   * substituição (e105102) na original; o cliente confere esse evento.
   * Idempotente como `emitir`.
   */
  substituir(dpsXml: string): Promise<NfseSubstituta>;
  /** Chave de acesso da NFS-e gerada a partir da DPS, ou null se não houver. Aceita o Id com ou sem "DPS". */
  consultarDps(idDps: string): Promise<(Processamento & { chaveAcesso: string; idDps: string }) | null>;
  /** Só verifica se já existe NFS-e para a DPS (HEAD, sem corpo). */
  existeDps(idDps: string): Promise<boolean>;
  /** XML da NFS-e, ou null se a chave não existir. */
  consultarNfse(chaveAcesso: string): Promise<(Processamento & { chaveAcesso: string; nfseXml: string }) | null>;
  /**
   * Registra um pedido de evento assinado (cancelamento etc.) e devolve o
   * evento, conferido: é desta chave e deste tipo e contém o pedido enviado.
   * Idempotente: se a resposta se perder ou o evento já existir com este
   * mesmo pedido, devolve o registrado (`recuperado: true`).
   */
  registrarEvento(chaveAcesso: string, pedidoXml: string): Promise<Evento>;
  /** Evento registrado (conferido: desta chave, tipo e sequência), ou null se não existir. */
  consultarEvento(chaveAcesso: string, tipoEvento: string | number, numSeqEvento?: number): Promise<Evento | null>;
  /** Fecha as conexões abertas (o processo pode sair sem isso; ver keepAlive). */
  fechar(): void;
}

const ID_DPS = /<infDPS\b[^>]*\bId="(DPS\d{42})"/;
/** Formato do leiaute (TSChaveNFSe). */
const CHAVE = /^[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]$/;

function processamento(json: Record<string, unknown> | null): Processamento {
  const p: Processamento = {};
  const amb = campo(json, 'tipoAmbiente');
  if (typeof amb === 'number') p.tipoAmbiente = amb;
  const ver = texto(json, 'versaoAplicativo');
  if (ver) p.versaoAplicativo = ver;
  const dh = texto(json, 'dataHoraProcessamento');
  if (dh) p.dataHoraProcessamento = dh;
  return p;
}

function errosDe(r: RespostaHttp): MensagemSefin[] {
  const m = mensagens(campo(r.json, 'erros') ?? campo(r.json, 'erro'));
  return m.length ? m : [{ descricao: r.texto.slice(0, 500) || 'resposta vazia' }];
}

/**
 * O que identifica um documento assinado dentro de outro: o elemento inf*
 * (byte a byte) e o valor da assinatura. A SEFIN embute a DPS na NFS-e, e o
 * pedido de evento no evento, preservando os dois; o restante do bloco
 * Signature ela reserializa (tags autofechadas), então não serve.
 */
function identidade(xml: string, raiz: 'DPS' | 'pedRegEvento', inf: 'infDPS' | 'infPedReg'): { inf: string; assinatura: string } | undefined {
  const i = xml.indexOf(`<${raiz}`);
  if (i < 0) return undefined;
  const fim = xml.indexOf(`</${raiz}>`, i);
  if (fim < 0) return undefined;
  const doc = xml.slice(i, fim);
  const a = doc.indexOf(`<${inf}`);
  const b = doc.indexOf(`</${inf}>`);
  const sig = /<SignatureValue>([^<]+)<\/SignatureValue>/.exec(doc)?.[1];
  if (a < 0 || b < a || !sig) return undefined;
  return { inf: doc.slice(a, b + `</${inf}>`.length), assinatura: sig.replace(/\s+/g, '') };
}

/**
 * Conferência estrutural (a autenticidade vem da assinatura, conferida à parte).
 *
 * Confere um evento devolvido pela SEFIN: Id <evento><infEvento
 * Id="EVT{chave}{tipo}{seq, 3 dígitos}"> lido pela estrutura, sem marcação
 * escondida e, se o pedido for dado, com uma só infPedReg idêntica à enviada.
 */
function eventoConfere(eventoXml: string, chave: string, tipo: string, seq: number | undefined, pedidoXml?: string): boolean {
  if (!marcacaoSimples(eventoXml)) return false;
  const id = idDoElemento(eventoXml, 'evento', 'infEvento');
  const prefixo = `EVT${chave}${tipo}`;
  if (!id?.startsWith(prefixo) || !/^\d{3}$/.test(id.slice(prefixo.length))) return false;
  if (seq !== undefined && Number(id.slice(prefixo.length)) !== seq) return false;
  if (pedidoXml === undefined) return true;
  const nosso = identidade(pedidoXml, 'pedRegEvento', 'infPedReg');
  const deles = identidade(eventoXml, 'pedRegEvento', 'infPedReg');
  return ocorrencias(eventoXml, 'infPedReg') === 1 && !!nosso && !!deles && nosso.inf === deles.inf && nosso.assinatura === deles.assinatura;
}

function erroEvento(operacao: string, status: number, descricao: string, resposta: string): ErroSefin {
  return new ErroSefin(operacao, status, [{ codigo: 'divergencia', descricao }], resposta);
}

/**
 * Confere que a NFS-e é desta chave e foi gerada a partir desta DPS: protege
 * contra resposta trocada. Que foi a SEFIN quem a emitiu, diz a assinatura.
 */
function divergencia(nfseXml: string, chaveAcesso: string, dpsXml: string): 'chave' | 'dps' | undefined {
  // Lida pela estrutura (raiz NFSe, primeiro filho infNFSe) e sem comentário,
  // CDATA ou PI: um Id ou um infDPS escondido não engana a comparação.
  if (!CHAVE.test(chaveAcesso) || !marcacaoSimples(nfseXml) || chaveDoId(nfseXml, 'NFSe', 'infNFSe', 'NFS') !== chaveAcesso) return 'chave';
  if (ocorrencias(nfseXml, 'infDPS') !== 1) return 'dps';
  const nossa = identidade(dpsXml, 'DPS', 'infDPS');
  const deles = identidade(nfseXml, 'DPS', 'infDPS');
  if (!nossa || !deles || nossa.inf !== deles.inf || nossa.assinatura !== deles.assinatura) return 'dps';
  return undefined;
}

function erroDivergencia(status: number, chaveAcesso: string, motivo: 'chave' | 'dps', resposta: string): ErroSefin {
  return new ErroSefin(
    'emissão',
    status,
    [
      {
        codigo: 'divergencia',
        descricao:
          motivo === 'chave'
            ? 'a chave de acesso devolvida é inválida ou não corresponde ao Id da NFS-e no XML'
            : 'a NFS-e devolvida não contém a DPS enviada',
        complemento: `chave ${chaveAcesso}; confira com consultarDps antes de reenviar`,
      },
    ],
    resposta,
  );
}

export function criarClienteSefin(op: OpcoesCliente): ClienteSefin {
  const base = (op.url ?? ENDERECOS[op.ambiente][op.versao ?? '1.02']).replace(/\/+$/, '');
  const tls = 'paraTls' in op.certificado ? op.certificado.paraTls() : op.certificado;
  const transporte: Transporte = criarTransporte({
    tls,
    ...(op.ca ? { ca: op.ca } : {}),
    ...(op.timeoutMs ? { timeoutMs: op.timeoutMs } : {}),
    ...(op.limiteResposta ? { limiteResposta: op.limiteResposta } : {}),
  });
  const tentativas = Math.max(1, op.tentativas ?? 3);
  const espera = op.espera ?? ((n: number) => 1000 * 3 ** (n - 1));
  const conferir = criarConferencia(op.assinatura);

  /** Confere a assinatura da SEFIN; `enviado`: o pedido que gerou o documento pode ter sido processado. */
  /** Devolve o XML conferido (sem a dupla codificação, se a assinatura confirmar o conserto). */
  async function autenticar(xml: string, raiz: 'NFSe' | 'evento', operacao: string, enviado: boolean): Promise<string> {
    if (!conferir) return xml;
    try {
      // Resposta a um pedido nosso (enviado) é nova: validade dos certificados avaliada agora.
      return await conferir(xml, raiz, raiz === 'NFSe' ? 'infNFSe' : 'infEvento', enviado);
    } catch (e) {
      if (e instanceof AssinaturaInvalida) throw new ErroAssinatura(operacao, e.message, enviado, e);
      throw e;
    }
  }

  async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<RespostaHttp> {
    const r = await transporte.requisitar(metodo, new URL(base + caminho), corpo);
    if (r.status >= 500 || r.status === 0) {
      // 5xx: a SEFIN (ou o balanceador) falhou; um POST pode ter sido processado.
      throw new ErroComunicacao(`SEFIN respondeu HTTP ${r.status}: ${r.texto.slice(0, 300)}`, metodo === 'POST');
    }
    return r;
  }

  /** A rota /dps/{id} quer só os 42 dígitos (com o prefixo "DPS", a SEFIN responde E2400). */
  function digitosId(id: string): string {
    const m = /^(?:DPS)?(\d{42})$/.exec(id);
    if (!m) throw new RangeError(`Id de DPS inválido (esperado "DPS" + 42 dígitos): ${id}`);
    return m[1]!;
  }
  function validarChave(chave: string): string {
    if (!CHAVE.test(chave)) throw new RangeError(`chave de acesso fora do formato (50 posições): ${chave}`);
    return chave;
  }

  async function consultarDps(idDps: string) {
    const digitos = digitosId(idDps);
    const r = await chamar('GET', `/dps/${digitos}`);
    if (r.status === 404) return null;
    const chaveAcesso = texto(r.json, 'chaveAcesso');
    if (r.status !== 200 || !chaveAcesso) throw new ErroSefin('consulta da DPS', r.status, errosDe(r), r.texto);
    return { ...processamento(r.json), chaveAcesso, idDps: `DPS${digitos}` };
  }

  async function consultarNfse(chaveAcesso: string) {
    const r = await chamar('GET', `/nfse/${validarChave(chaveAcesso)}`);
    if (r.status === 404) return null;
    const b64 = texto(r.json, 'nfseXmlGZipB64');
    if (r.status !== 200 || !b64) throw new ErroSefin('consulta da NFS-e', r.status, errosDe(r), r.texto);
    const recebido = descompactar(b64);
    // A assinatura prova a origem, não que é a nota pedida: o Id assinado tem de ser desta chave.
    if (!marcacaoSimples(recebido) || chaveDoId(recebido, 'NFSe', 'infNFSe', 'NFS') !== chaveAcesso)
      throw erroEvento('consulta da NFS-e', r.status, `a NFS-e devolvida não é a da chave ${chaveAcesso}`, r.texto);
    const nfseXml = await autenticar(recebido, 'NFSe', 'consulta da NFS-e', false);
    return { ...processamento(r.json), chaveAcesso, nfseXml };
  }

  /** Busca a NFS-e já gerada para a DPS e confere que é desta DPS. */
  async function recuperar(idDps: string, dpsXml: string): Promise<NfseEmitida | null> {
    const dps = await consultarDps(idDps);
    if (!dps) return null;
    const nfse = await consultarNfse(dps.chaveAcesso);
    if (!nfse) return null;
    const problema = divergencia(nfse.nfseXml, dps.chaveAcesso, dpsXml);
    if (problema === 'chave') throw erroDivergencia(200, dps.chaveAcesso, problema, '');
    if (problema === 'dps') {
      throw new ErroSefin(
        'emissão',
        409,
        [
          {
            codigo: 'E0014',
            descricao: 'já existe NFS-e para esta série e número, gerada a partir de outra DPS',
            complemento: `chave ${dps.chaveAcesso}`,
          },
        ],
        '',
      );
    }
    return { ...processamento(null), ...dps, nfseXml: nfse.nfseXml, alertas: [], recuperada: true };
  }

  async function emitir(dpsXml: string): Promise<NfseEmitida> {
    const idDps = ID_DPS.exec(dpsXml)?.[1];
    if (!idDps) throw new RangeError('o XML não contém uma infDPS com Id válido');
    const corpo = { dpsXmlGZipB64: compactar(dpsXml) };
    let ultimo: ErroComunicacao | undefined;
    let talvezProcessada = false;

    for (let n = 1; n <= tentativas; n++) {
      if (n > 1) await esperar(espera(n - 1));
      if (talvezProcessada) {
        // A tentativa anterior pode ter gerado a nota: consultar antes de reenviar.
        try {
          const rec = await recuperar(idDps, dpsXml);
          if (rec) return rec;
        } catch (e) {
          if (!(e instanceof ErroComunicacao)) throw e;
          ultimo = e;
          continue; // consulta também falhou: não reenviar às cegas, tentar de novo
        }
      }
      let r: RespostaHttp;
      try {
        r = await chamar('POST', '/nfse', corpo);
      } catch (e) {
        if (!(e instanceof ErroComunicacao)) throw e;
        ultimo = e;
        talvezProcessada ||= e.enviado;
        continue;
      }
      const chaveAcesso = texto(r.json, 'chaveAcesso');
      const b64 = texto(r.json, 'nfseXmlGZipB64');
      if (r.status >= 200 && r.status < 300 && chaveAcesso && b64) {
        const nfseXml = descompactar(b64);
        // Defesa: nunca devolver como desta DPS uma nota que não a contém.
        const problema = divergencia(nfseXml, chaveAcesso, dpsXml);
        if (problema) throw erroDivergencia(r.status, chaveAcesso, problema, r.texto);
        // A nota provavelmente existe: ErroAssinatura com enviado, para consultar antes de reenviar.
        const conferido = await autenticar(nfseXml, 'NFSe', 'emissão', true);
        return {
          ...processamento(r.json),
          chaveAcesso,
          // Não usar o "idDps" da resposta: na prática ele traz o Id da NFS-e ("NFS...").
          idDps,
          nfseXml: conferido,
          alertas: mensagens(campo(r.json, 'alertas')),
          recuperada: false,
        };
      }
      const erro = new ErroSefin('emissão', r.status, errosDe(r), r.texto);
      if (erro.tem('E0014')) {
        const rec = await recuperar(idDps, dpsXml);
        if (rec) return rec;
      }
      throw erro;
    }
    throw new ErroComunicacao(
      `emissão sem resposta após ${tentativas} tentativa(s)${talvezProcessada ? '; a DPS pode ter sido processada: consulte com consultarDps' : ''}: ${ultimo?.message}`,
      talvezProcessada,
      ultimo,
    );
  }

  async function registrarEvento(chaveAcesso: string, pedidoXml: string): Promise<Evento> {
    validarChave(chaveAcesso);
    // O tipo vem do Id do pedido (PRE{chave}{tipo}), que precisa ser desta chave.
    const idPedido = idDoElemento(pedidoXml, 'pedRegEvento', 'infPedReg');
    const m = idPedido ? /^PRE([0-9A-Z]{50})(\d{6})$/.exec(idPedido) : null;
    if (!m || m[1] !== chaveAcesso) throw new RangeError(`o pedido de evento não é desta chave (Id esperado: PRE${chaveAcesso} + tipo)`);
    const tipo = m[2]!;
    const corpo = { pedidoRegistroEventoXmlGZipB64: compactar(pedidoXml) };

    /** O evento deste tipo já registrado com este mesmo pedido, se houver. */
    async function jaRegistrado(): Promise<Evento | null> {
      const ev = await consultarEvento(chaveAcesso, tipo, 1);
      return ev && eventoConfere(ev.eventoXml, chaveAcesso, tipo, 1, pedidoXml) ? { ...ev, recuperado: true } : null;
    }

    let ultimo: ErroComunicacao | undefined;
    let talvezRegistrado = false;
    for (let n = 1; n <= tentativas; n++) {
      if (n > 1) await esperar(espera(n - 1));
      if (talvezRegistrado) {
        try {
          const rec = await jaRegistrado();
          if (rec) return rec;
        } catch (e) {
          if (!(e instanceof ErroComunicacao)) throw e;
          ultimo = e;
          continue;
        }
      }
      let r: RespostaHttp;
      try {
        r = await chamar('POST', `/nfse/${chaveAcesso}/eventos`, corpo);
      } catch (e) {
        if (!(e instanceof ErroComunicacao)) throw e;
        ultimo = e;
        talvezRegistrado ||= e.enviado;
        continue;
      }
      const b64 = texto(r.json, 'eventoXmlGZipB64');
      if (r.status >= 200 && r.status < 300 && b64) {
        const eventoXml = descompactar(b64);
        if (!eventoConfere(eventoXml, chaveAcesso, tipo, undefined, pedidoXml))
          throw erroEvento('registro de evento', r.status, 'o evento devolvido não contém o pedido enviado, ou não é desta chave e tipo', r.texto);
        return { ...processamento(r.json), eventoXml: await autenticar(eventoXml, 'evento', 'registro de evento', true), recuperado: false };
      }
      // Recusa: se o mesmo pedido já está registrado (reenvio), devolver o evento.
      const erro = new ErroSefin('registro de evento', r.status, errosDe(r), r.texto);
      const rec = r.status < 500 ? await jaRegistrado().catch(() => null) : null;
      if (rec) return rec;
      throw erro;
    }
    throw new ErroComunicacao(
      `registro de evento sem resposta após ${tentativas} tentativa(s)${talvezRegistrado ? '; o evento pode ter sido registrado: consulte com consultarEvento' : ''}: ${ultimo?.message}`,
      talvezRegistrado,
      ultimo,
    );
  }

  async function substituir(dpsXml: string): Promise<NfseSubstituta> {
    // A DPS é nossa (assinada aqui): basta achar o grupo subst dentro da infDPS.
    const inf = identidade(dpsXml, 'DPS', 'infDPS')?.inf ?? '';
    const substituida = /<subst>[ \t\r\n]*<chSubstda>([0-9A-Z]{50})<\/chSubstda>/.exec(inf)?.[1];
    if (!substituida || !CHAVE.test(substituida)) throw new RangeError('a DPS não tem o grupo subst com chSubstda: para nota nova, use emitir');
    const nota = await emitir(dpsXml);
    // A nota já existe: falha de rede na conferência não pode escondê-la (evento: null, consultar depois).
    const evento = await consultarEvento(substituida, 105102, 1).catch((e: unknown) => {
      if (e instanceof ErroComunicacao) return null;
      throw e;
    });
    if (evento) {
      const aponta = [...evento.eventoXml.matchAll(/<chSubstituta>([0-9A-Z]{50})<\/chSubstituta>/g)].map((x) => x[1]);
      if (aponta.length !== 1 || aponta[0] !== nota.chaveAcesso)
        throw erroEvento('emissão', 409, `a nota ${substituida} foi substituída por outra NFS-e, não por ${nota.chaveAcesso}`, '');
    }
    return { ...nota, substituida, evento };
  }

  async function consultarEvento(chaveAcesso: string, tipoEvento: string | number, numSeqEvento = 1): Promise<Evento | null> {
    const tipo = String(tipoEvento).replace(/^e/, '');
    if (!/^\d{6}$/.test(tipo)) throw new RangeError(`tipo de evento deve ter 6 dígitos: ${tipoEvento}`);
    const r = await chamar('GET', `/nfse/${validarChave(chaveAcesso)}/eventos/${tipo}/${numSeqEvento}`);
    if (r.status === 404) return null;
    // Swagger: { eventoXmlGZipB64 }. Na prática: { eventos: [{ arquivoXml, dataHoraRecebimento, ... }] },
    // com o gzip em base64 duas vezes (descompactar trata).
    const lista = campo(r.json, 'eventos');
    const item = Array.isArray(lista) ? (lista[0] as Record<string, unknown> | undefined) : undefined;
    const b64 = texto(r.json, 'eventoXmlGZipB64') ?? texto(item, 'arquivoXml');
    if (r.status === 200 && b64) {
      const ev: Evento = { ...processamento(r.json), eventoXml: descompactar(b64) };
      if (!eventoConfere(ev.eventoXml, chaveAcesso, tipo, numSeqEvento))
        throw erroEvento('consulta de evento', r.status, `o evento devolvido não é o ${tipo} nº ${numSeqEvento} desta chave`, r.texto);
      // Na consulta, a SEFIN real devolve o texto com dupla codificação UTF-8 (a assinatura cobre o certo).
      ev.eventoXml = await autenticar(ev.eventoXml, 'evento', 'consulta de evento', false);
      const recebido = texto(item, 'dataHoraRecebimento');
      if (recebido) ev.dataHoraRecebimento = recebido;
      return ev;
    }
    throw new ErroSefin('consulta de evento', r.status, errosDe(r), r.texto);
  }

  async function existeDps(idDps: string): Promise<boolean> {
    const r = await chamar('HEAD', `/dps/${digitosId(idDps)}`);
    if (r.status === 200) return true;
    if (r.status === 404) return false;
    throw new ErroSefin('consulta da DPS', r.status, errosDe(r), r.texto);
  }

  return { emitir, substituir, consultarDps, existeDps, consultarNfse, registrarEvento, consultarEvento, fechar: transporte.fechar };
}
