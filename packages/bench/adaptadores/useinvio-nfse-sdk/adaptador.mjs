// @useinvio/nfse-sdk: leiaute 1.01. Cada DPS passa por XSD (libxml2-wasm) e pela
// verificação da própria assinatura. O endereço da SEFIN é fixo no código (sem
// opção de URL), então as emissões contra o mock ficam de fora.
import { gzipBase64, NfseCertificate, prepararNota } from '@useinvio/nfse-sdk';
import { NOTA, versaoDe } from '../dados.mjs';

export const nome = '@useinvio/nfse-sdk';
export const escopo = {
  validaXsd: 'libxml2-wasm',
  pdf: false,
  leiaute: '1.01',
  notas: 'confere a própria assinatura a cada DPS; URL da SEFIN fixa no código, sem emissões contra o mock',
};
export const versao = () => versaoDe(import.meta.url, '@useinvio/nfse-sdk');

export const carregar = (pfx, senha) => NfseCertificate.fromPfx(pfx, senha);

function pedido(n) {
  const { prestador: p, tomador: t, servico: s, tributos: tr } = NOTA;
  return {
    ambiente: 'restrita',
    prestador: { cnpj: p.cnpj, cLocEmi: NOTA.municipio, serie: NOTA.serie, opSimpNac: p.opSimpNac, regApTribSN: p.regApTribSN, regEspTrib: p.regEspTrib },
    servico: { cTribNac: s.cTribNac, xDescServ: s.descricao, cLocPrestacao: NOTA.municipio, cNBS: s.cNBS },
    emissao: {
      nDPS: String(n),
      dhEmi: NOTA.dhEmi,
      dCompet: NOTA.dCompet,
      valores: { vServ: s.valor },
      tributacaoMunicipal: { tribISSQN: tr.tribISSQN, tpRetISSQN: tr.tpRetISSQN },
      totTrib: { pTotTribSN: tr.pTotTribSN },
      tomador: {
        CNPJ: t.cnpj,
        xNome: t.nome,
        email: t.email,
        end: { endNac: { cMun: t.endereco.cMun, CEP: t.endereco.cep }, xLgr: t.endereco.logradouro, nro: t.endereco.numero, xBairro: t.endereco.bairro },
      },
    },
  };
}

export async function dps(cert, n) {
  return gzipBase64(prepararNota(pedido(n), cert, { ambiente: 'restrita' }).signedXml);
}
// Sem cliente(): o SDK não deixa apontar para outro endereço.
