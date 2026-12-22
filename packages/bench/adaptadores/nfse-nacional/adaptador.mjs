// nfse-nacional: leiaute 1.01. Valida com Zod e regras próprias (não com o XSD).
// O emitir() do SDK relê o .pfx a cada nota; o adaptador usa o emitir() como vem.
import { buildDpsXml, compressXml, ContribuinteService, loadCertificate, signXml, TipoEvento, validateDps } from 'nfse-nacional';
import { NOTA, idDps, versaoDe } from '../dados.mjs';

export const nome = 'nfse-nacional';
export const escopo = {
  validaXsd: 'Zod derivado do XSD 1.01',
  pdf: true,
  leiaute: '1.01',
  notas: 'não confere o certificado do servidor (rejectUnauthorized: false fixo); emitir() relê o .pfx a cada nota',
};
export const versao = () => versaoDe(import.meta.url, 'nfse-nacional');

export function carregar(pfx, senha) {
  return { pfx, senha, cert: loadCertificate(pfx, senha) };
}

function dadosDps(n) {
  const { prestador: p, tomador: t, servico: s, tributos: tr } = NOTA;
  return {
    infDps: {
      id: idDps(n),
      tipoAmbiente: 2,
      dataEmissao: NOTA.dhEmi,
      numeroDps: String(n),
      serie: NOTA.serie,
      dataCompetencia: NOTA.dCompet,
      tipoEmitente: 1,
      codigoLocalEmissao: NOTA.municipio,
      prestador: { cnpj: p.cnpj, inscricaoMunicipal: p.im, regimeTributario: { opSimpNac: Number(p.opSimpNac), regApTribSN: Number(p.regApTribSN), regEspTrib: Number(p.regEspTrib) } },
      tomador: {
        cnpj: t.cnpj,
        nome: t.nome,
        email: t.email,
        endereco: { cMun: t.endereco.cMun, cep: t.endereco.cep, xLgr: t.endereco.logradouro, nro: t.endereco.numero, xBairro: t.endereco.bairro },
      },
      servico: { localPrestacao: { cLocPrestacao: NOTA.municipio }, codigoServico: { cServTribNac: s.cTribNac, cNBSPrinc: s.cNBS }, xDescServ: s.descricao },
      valores: { vServico: Number(s.valor) },
      tributacao: {
        issqn: { tributacaoIssqn: Number(tr.tribISSQN), tipoRetencaoIssqn: Number(tr.tpRetISSQN) },
        percentualTotalTributosSN: Number(tr.pTotTribSN),
      },
    },
  };
}

export async function dps(ctx, n) {
  // O mesmo caminho do emitir() do SDK, com o certificado já carregado.
  const d = dadosDps(n);
  const v = validateDps(d);
  if (!v.isValid) throw new Error(`DPS inválida para o SDK: ${JSON.stringify(v.errors).slice(0, 300)}`);
  return compressXml(signXml(buildDpsXml(d), 'infDPS', ctx.cert, 'SHA256'));
}

export async function cliente(ctx, { url }) {
  const svc = new ContribuinteService({
    ambiente: 2,
    certificateData: ctx.pfx,
    certificatePassword: ctx.senha,
    endpoint: { producao: url, homologacao: url },
  });
  return {
    async emitir(n) {
      const r = await svc.emitir(dadosDps(n));
      if (!r.chaveAcesso) throw new Error(`sem chave: ${r.cStat} ${r.xMotivo}`);
      return r.chaveAcesso;
    },
    async consultar(chave) {
      const r = await svc.consultar(chave);
      return r.nfse?.originalXml ?? '';
    },
    async cancelar(chave) {
      await svc.cancelar({
        chNFSe: chave,
        tipoEvento: TipoEvento.Cancelamento,
        tipoAmbiente: 2,
        cnpjAutor: NOTA.prestador.cnpj,
        cMotivo: 1,
        xMotivo: 'Cancelamento do benchmark do nfse-lite.',
        dhEvento: '2026-12-21T18:00:00-03:00',
      });
    },
    fechar() {},
  };
}
