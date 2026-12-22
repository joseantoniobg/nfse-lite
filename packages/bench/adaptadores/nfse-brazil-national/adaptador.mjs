// nfse-brazil-national: perfil de leiaute padrão ("production", DPS versao 1.00),
// assinatura RSA-SHA1. Validação XSD existe (xmllint nativo), mas o issueNfse não a chama.
import { Agent } from 'node:https';
import { gzipSync } from 'node:zlib';
import { NfseNationalClient } from 'nfse-brazil-national';
import { NOTA, idDps, versaoDe } from '../dados.mjs';

export const nome = 'nfse-brazil-national';
export const escopo = {
  validaXsd: false,
  pdf: true,
  leiaute: '1.00 (perfil padrão)',
  notas: 'assina com RSA-SHA1; XSD por xmllint nativo só sob demanda; relê e recompila o template a cada DPS',
};
export const versao = () => versaoDe(import.meta.url, 'nfse-brazil-national');

const novo = (pfx, senha, baseURL, axiosConfig) => new NfseNationalClient({ baseURL, certificate: pfx, password: senha, ...(axiosConfig ? { axiosConfig } : {}) });

export function carregar(pfx, senha) {
  // O SDK só lê o certificado na primeira operação (preguiçoso): a 1ª DPS da partida inclui essa leitura.
  return { pfx, senha, offline: novo(pfx, senha, 'https://localhost:9') };
}

function dadosDps(n) {
  const { prestador: p, tomador: t, servico: s, tributos: tr } = NOTA;
  return {
    id: idDps(n),
    ambiente: '2',
    dataEmissao: NOTA.dhEmi,
    versaoAplicacao: 'bench',
    serie: NOTA.serie,
    numero: String(n),
    competencia: NOTA.dCompet,
    tipoEmitente: '1',
    municipioEmissao: NOTA.municipio,
    prestador: { cnpj: p.cnpj, optanteSimplesNacional: p.opSimpNac, regimeApuracaoTributacaoSN: p.regApTribSN, regimeEspecialTributacao: p.regEspTrib },
    tomador: {
      cnpj: t.cnpj,
      nome: t.nome,
      email: t.email,
      endereco: { codigoMunicipio: t.endereco.cMun, cep: t.endereco.cep, logradouro: t.endereco.logradouro, numero: t.endereco.numero, bairro: t.endereco.bairro },
    },
    servico: { municipioPrestacao: NOTA.municipio, codigoTributacaoNacional: s.cTribNac, descricao: s.descricao, codigoNbs: s.cNBS },
    valores: { valorServicos: s.valor, tributacaoIssqn: tr.tribISSQN, tipoRetencaoIssqn: tr.tpRetISSQN, percentualTotalTributosSN: tr.pTotTribSN },
  };
}

export async function dps(ctx, n) {
  // O SDK não exporta o gzip: o mesmo zlib que ele usa por dentro.
  return gzipSync(Buffer.from(await ctx.offline.generateDpsXml(dadosDps(n)), 'utf8')).toString('base64');
}

export async function cliente(ctx, { url, ca }) {
  // Agente próprio só para confiar na CA do mock; o SDK então não monta o dele (mTLS vai no agente).
  const c = novo(ctx.pfx, ctx.senha, url, { httpsAgent: new Agent({ pfx: ctx.pfx, passphrase: ctx.senha, ca, keepAlive: true }) });
  return {
    async emitir(n) {
      const r = await c.issueNfse(dadosDps(n));
      if (!r?.chaveAcesso) throw new Error(`sem chave: ${JSON.stringify(r).slice(0, 200)}`);
      return r.chaveAcesso;
    },
    async consultar(chave) {
      return JSON.stringify(await c.getNfse(chave));
    },
    async cancelar(chave) {
      await c.cancelNfse({
        id: NfseNationalClient.generateEventId(chave, '101101'),
        ambiente: '2',
        versaoAplicacao: 'bench',
        dataHoraEvento: '2026-12-21T18:00:00-03:00',
        cnpjAutor: NOTA.prestador.cnpj,
        chaveAcesso: chave,
        codigoMotivo: '1',
        descricaoMotivo: 'Cancelamento do benchmark do nfse-lite.',
      });
    },
    fechar() {},
  };
}
