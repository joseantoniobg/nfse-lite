// open-nfse: layout nt009 (DPS 1.02), o mesmo do nfse-lite. Validação XSD padrão
// ligada (xmllint-wasm); consulta de CEP desligada (iria à internet).
import { Ambiente, buildDps, JustificativaCancelamento, NfseClient, parsePfx } from 'open-nfse';
import { Agent } from 'undici';
import { NOTA, versaoDe } from '../dados.mjs';

export const nome = 'open-nfse';
export const escopo = {
  validaXsd: 'xmllint-wasm (Worker novo por DPS)',
  pdf: true,
  leiaute: '1.02',
  notas: 'confere CPF/CNPJ; consulta de CEP no ViaCEP desligada no benchmark',
};
export const versao = () => versaoDe(import.meta.url, 'open-nfse');

export function carregar(pfx, senha) {
  return { pfx, senha, cert: parsePfx(pfx, senha) };
}

const OPCOES = { skipCepValidation: true };

function params(n) {
  const { prestador: p, tomador: t, servico: s, tributos: tr } = NOTA;
  return buildDps({
    layout: 'nt009',
    emitente: { cnpj: p.cnpj, codMunicipio: NOTA.municipio, inscricaoMunicipal: p.im, regime: { opSimpNac: p.opSimpNac, regEspTrib: p.regEspTrib, regApTribSN: p.regApTribSN } },
    serie: NOTA.serie,
    nDPS: String(n),
    tpAmb: '2',
    dhEmi: new Date(NOTA.dhEmi),
    dCompet: new Date(`${NOTA.dCompet}T12:00:00-03:00`),
    verAplic: 'bench',
    servico: { cTribNac: s.cTribNac, cNBS: s.cNBS, descricao: s.descricao, codMunicipioPrestacao: NOTA.municipio },
    valores: { vServ: Number(s.valor), tribISSQN: tr.tribISSQN, tpRetISSQN: tr.tpRetISSQN, pTotTribSN: Number(tr.pTotTribSN) },
    tomador: {
      documento: { CNPJ: t.cnpj },
      nome: t.nome,
      email: t.email,
      endereco: { codMunicipio: t.endereco.cMun, cep: t.endereco.cep, logradouro: t.endereco.logradouro, numero: t.endereco.numero, bairro: t.endereco.bairro },
    },
  });
}

function novoCliente(ctx, url, ca) {
  const dispatcher = ca ? new Agent({ allowH2: false, connect: { key: ctx.cert.keyPem, cert: ctx.cert.certPem, ca } }) : undefined;
  return new NfseClient({
    layout: 'nt009',
    ambiente: Ambiente.ProducaoRestrita,
    certificado: { pfx: ctx.pfx, password: ctx.senha },
    endpoints: { sefin: url, adn: url },
    ...(dispatcher ? { dispatcher } : {}),
  });
}

let seco;
export async function dps(ctx, n) {
  // O dry run do próprio SDK: monta, valida, assina e compacta, sem enviar.
  seco ??= novoCliente(ctx, 'https://localhost:9', undefined);
  return (await seco.emitirDpsPronta(params(n), { ...OPCOES, dryRun: true })).xmlDpsGZipB64;
}

export async function cliente(ctx, { url, ca }) {
  const c = novoCliente(ctx, url, ca);
  return {
    async emitir(n) {
      return (await c.emitirDpsPronta(params(n), OPCOES)).chaveAcesso;
    },
    async consultar(chave) {
      return (await c.fetchByChave(chave)).xmlNfse;
    },
    async cancelar(chave) {
      const r = await c.cancelar({
        chaveAcesso: chave,
        autor: { CNPJ: NOTA.prestador.cnpj },
        cMotivo: JustificativaCancelamento.ErroEmissao,
        xMotivo: 'Cancelamento do benchmark do nfse-lite.',
      });
      if (r.status !== 'ok') throw new Error(`cancelamento não concluído: ${r.status}`);
    },
    fechar: () => c.close?.(),
  };
}
