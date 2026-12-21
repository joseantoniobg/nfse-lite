/**
 * Cliente da SEFIN Nacional: emissão (idempotente), consultas e eventos.
 */
import { setTimeout as esperar } from 'node:timers/promises';
import { campo, ErroComunicacao, ErroSefin, mensagens, texto, type MensagemSefin } from './erros.ts';
import { compactar, criarTransporte, descompactar, type RespostaHttp, type Transporte } from './http.ts';
import { chaveDoId, marcacaoSimples, ocorrencias } from '../xml/id.ts';

export { ErroComunicacao, ErroSefin, type MensagemSefin } from './erros.ts';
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
   * a chave e que a DPS dentro é a enviada; a assinatura da NFS-e em si ainda
   * não é verificada (a autenticidade vem do TLS com a SEFIN).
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
  eventoXml: string;
  /** Só na consulta. */
  dataHoraRecebimento?: string;
}

export interface ClienteSefin {
  /**
   * Envia a DPS assinada e devolve a NFS-e. Idempotente: se a resposta se
   * perder (prazo, conexão, 5xx) ou a SEFIN disser que a DPS já existe
   * (E0014), recupera a nota por `GET /dps/{id}` em vez de duplicar.
   */
  emitir(dpsXml: string): Promise<NfseEmitida>;
  /** Chave de acesso da NFS-e gerada a partir da DPS, ou null se não houver. Aceita o Id com ou sem "DPS". */
  consultarDps(idDps: string): Promise<(Processamento & { chaveAcesso: string; idDps: string }) | null>;
  /** Só verifica se já existe NFS-e para a DPS (HEAD, sem corpo). */
  existeDps(idDps: string): Promise<boolean>;
  /** XML da NFS-e, ou null se a chave não existir. */
  consultarNfse(chaveAcesso: string): Promise<(Processamento & { chaveAcesso: string; nfseXml: string }) | null>;
  /** Registra um pedido de evento assinado (cancelamento etc.) e devolve o evento. */
  registrarEvento(chaveAcesso: string, pedidoXml: string): Promise<Evento>;
  /** Evento registrado, ou null se não existir. */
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
 * O que identifica a DPS dentro de um XML: a infDPS (byte a byte) e o valor da
 * assinatura. A SEFIN embute a DPS na NFS-e preservando os dois; o restante
 * do bloco Signature ela reserializa (tags autofechadas), então não serve.
 */
function identidadeDps(xml: string): { inf: string; assinatura: string } | undefined {
  const i = xml.indexOf('<DPS');
  if (i < 0) return undefined;
  const fim = xml.indexOf('</DPS>', i);
  if (fim < 0) return undefined;
  const dps = xml.slice(i, fim);
  const a = dps.indexOf('<infDPS');
  const b = dps.indexOf('</infDPS>');
  const sig = /<SignatureValue>([^<]+)<\/SignatureValue>/.exec(dps)?.[1];
  if (a < 0 || b < a || !sig) return undefined;
  return { inf: dps.slice(a, b + '</infDPS>'.length), assinatura: sig.replace(/\s+/g, '') };
}

/**
 * Confere que a NFS-e é desta chave e foi gerada a partir desta DPS. Não é
 * prova criptográfica de que a SEFIN emitiu a nota (isso exige verificar a
 * assinatura da própria NFS-e): protege contra resposta trocada ou corrompida.
 */
function divergencia(nfseXml: string, chaveAcesso: string, dpsXml: string): 'chave' | 'dps' | undefined {
  // Lida pela estrutura (raiz NFSe, primeiro filho infNFSe) e sem comentário,
  // CDATA ou PI: um Id ou um infDPS escondido não engana a comparação.
  if (!CHAVE.test(chaveAcesso) || !marcacaoSimples(nfseXml) || chaveDoId(nfseXml, 'NFSe', 'infNFSe', 'NFS') !== chaveAcesso) return 'chave';
  if (ocorrencias(nfseXml, 'infDPS') !== 1) return 'dps';
  const nossa = identidadeDps(dpsXml);
  const deles = identidadeDps(nfseXml);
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
    return { ...processamento(r.json), chaveAcesso: texto(r.json, 'chaveAcesso') ?? chaveAcesso, nfseXml: descompactar(b64) };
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
        return {
          ...processamento(r.json),
          chaveAcesso,
          // Não usar o "idDps" da resposta: na prática ele traz o Id da NFS-e ("NFS...").
          idDps,
          nfseXml,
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
    const r = await chamar('POST', `/nfse/${validarChave(chaveAcesso)}/eventos`, { pedidoRegistroEventoXmlGZipB64: compactar(pedidoXml) });
    const b64 = texto(r.json, 'eventoXmlGZipB64');
    if (r.status >= 200 && r.status < 300 && b64) return { ...processamento(r.json), eventoXml: descompactar(b64) };
    throw new ErroSefin('registro de evento', r.status, errosDe(r), r.texto);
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

  return { emitir, consultarDps, existeDps, consultarNfse, registrarEvento, consultarEvento, fechar: transporte.fechar };
}
