// nfse-js: leiaute 1.01 (o único que gera). Validação XSD é opcional no SDK
// (xmllint-wasm) e fica desligada, como no caminho padrão do README; a
// validação semântica local (serializeDps) roda sempre.
import { createDps, decimal, decimal2v2, serializeDps } from 'nfse-js/core';
import { createEventRequest, serializeEventRequest } from 'nfse-js/events';
import { createPkcs12Signer, signDpsXml, signEventRequestXml } from 'nfse-js/signing';
import { createNodeHttpTransport, createSefinClient, gzipBase64XmlJsonPayload } from 'nfse-js/transport';
import { NOTA, idDps, versaoDe } from '../dados.mjs';

export const nome = 'nfse-js';
export const escopo = { validaXsd: false, pdf: false, leiaute: '1.01', notas: 'XSD opcional (xmllint-wasm), desligado como no README' };
export const versao = () => versaoDe(import.meta.url, 'nfse-js');

export function carregar(pfx, senha) {
  return { pfx, senha, signer: createPkcs12Signer(new Uint8Array(pfx), { password: senha }) };
}

function xmlDps(n) {
  const { prestador: p, tomador: t, servico: s, tributos: tr } = NOTA;
  return serializeDps(
    createDps({
      infDPS: {
        Id: idDps(n),
        tpAmb: '2',
        dhEmi: NOTA.dhEmi,
        verAplic: 'bench',
        serie: NOTA.serie,
        nDPS: String(n),
        dCompet: NOTA.dCompet,
        tpEmit: '1',
        cLocEmi: NOTA.municipio,
        prest: { CNPJ: p.cnpj, IM: p.im, regTrib: { opSimpNac: p.opSimpNac, regApTribSN: p.regApTribSN, regEspTrib: p.regEspTrib } },
        toma: {
          CNPJ: t.cnpj,
          xNome: t.nome,
          end: { endNac: { cMun: t.endereco.cMun, CEP: t.endereco.cep }, xLgr: t.endereco.logradouro, nro: t.endereco.numero, xBairro: t.endereco.bairro },
          email: t.email,
        },
        serv: { locPrest: { cLocPrestacao: NOTA.municipio }, cServ: { cTribNac: s.cTribNac, xDescServ: s.descricao, cNBS: s.cNBS } },
        valores: {
          vServPrest: { vServ: decimal(s.valor) },
          trib: { tribMun: { tribISSQN: tr.tribISSQN, tpRetISSQN: tr.tpRetISSQN }, totTrib: { pTotTribSN: decimal2v2(tr.pTotTribSN) } },
        },
      },
    }),
  );
}

const assinada = (ctx, n) => signDpsXml(xmlDps(n), ctx.signer);

export async function dps(ctx, n) {
  return JSON.parse(gzipBase64XmlJsonPayload(await assinada(ctx, n), 'dpsXmlGZipB64').body).dpsXmlGZipB64;
}

export async function cliente(ctx, { url, ca }) {
  const sefin = createSefinClient({
    environment: 'restricted-production',
    endpoints: { sefin: url, adnContributor: url, municipalParameters: url },
    transport: createNodeHttpTransport({ tls: { pfx: ctx.pfx, passphrase: ctx.senha, ca } }),
  });
  return {
    async emitir(n) {
      const r = await sefin.submitDps(gzipBase64XmlJsonPayload(await assinada(ctx, n), 'dpsXmlGZipB64'));
      if (r.payload.kind !== 'success') throw new Error(`rejeição: ${r.payload.originalBody.slice(0, 200)}`);
      return r.payload.raw.chaveAcesso;
    },
    async consultar(chave) {
      const r = await sefin.getNfse(chave);
      if (r.payload.kind !== 'success') throw new Error('consulta sem documento');
      return r.payload.originalBody;
    },
    async cancelar(chave) {
      const pedido = serializeEventRequest(
        createEventRequest({
          infPedReg: {
            tpAmb: '2',
            verAplic: 'bench',
            dhEvento: '2026-12-21T18:00:00-03:00',
            autor: { CNPJAutor: NOTA.prestador.cnpj },
            chNFSe: chave,
            evento: { code: 'e101101', cMotivo: '1', xMotivo: 'Cancelamento do benchmark do nfse-lite.' },
          },
        }),
      );
      const r = await sefin.registerEvent(chave, gzipBase64XmlJsonPayload(await signEventRequestXml(pedido, ctx.signer), 'pedidoRegistroEventoXmlGZipB64'));
      if (r.payload.kind !== 'success') throw new Error(`cancelamento recusado: ${r.payload.originalBody.slice(0, 200)}`);
    },
    fechar() {},
  };
}
