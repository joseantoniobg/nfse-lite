// Referência, não um SDK: as mesmas requisições das emissões (corpo do mesmo
// tamanho, gzip + base64, mTLS, keep-alive) feitas com node:https puro, sem
// montar, validar nem assinar nada. Mostra o piso de memória do próprio Node:
// nenhum SDK em Node fica abaixo disso nesse cenário.
import { randomBytes } from 'node:crypto';
import { Agent, request } from 'node:https';
import { gzipSync } from 'node:zlib';
import { dpsNacional } from '../dados.mjs';

export const nome = 'referência: node:https puro';
export const escopo = { validaXsd: false, pdf: false, leiaute: '—', notas: 'só transporte; o piso do Node no cenário de emissões' };
export const cenarios = ['emissoes'];
export const versao = async () => process.version;
export const carregar = (pfx, senha) => ({ pfx, senha });
export const dps = () => {
  throw new Error('a referência só mede o transporte');
};

// A mesma nota dos SDKs, serializada direto, com assinatura (RSA-2048) e
// certificado de bytes aleatórios, que não comprimem, como os reais. O tamanho
// do certificado foi escolhido para o corpo comprimido ficar igual ao da DPS
// assinada pelo nfse-lite com o certificado das fixtures (~2,2 KB): referência
// maior inflaria o piso e favoreceria o nfse-lite. O benchmark sobe o mock com --sem-conferir-assinatura.
const xml = (nome, v) =>
  typeof v === 'object' ? `<${nome}>${Object.entries(v).map(([k, x]) => xml(k, x)).join('')}</${nome}>` : `<${nome}>${v}</${nome}>`;
const assinatura =
  '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>' +
  '<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/><Reference URI=""><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>' +
  '<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/></Transforms><DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>' +
  `<DigestValue>${randomBytes(32).toString('base64')}</DigestValue></Reference></SignedInfo><SignatureValue>${randomBytes(256).toString('base64')}</SignatureValue>` +
  `<KeyInfo><X509Data><X509Certificate>${randomBytes(960).toString('base64')}</X509Certificate></X509Data></KeyInfo></Signature>`;
export function corpoDps(n) {
  const { Id, ...campos } = dpsNacional(n);
  const inf = Object.entries(campos).map(([k, v]) => xml(k, v)).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infDPS Id="${Id}">${inf}</infDPS>${assinatura}</DPS>`;
}
const LIMITE = 10 * 1024 * 1024;

export async function cliente(ctx, { url, ca }) {
  const agent = new Agent({ keepAlive: true, maxSockets: 8, pfx: ctx.pfx, passphrase: ctx.senha, ca });
  const chamar = (metodo, caminho, corpo) =>
    new Promise((ok, erro) => {
      const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
      const r = request(new URL(caminho, url), { method: metodo, agent, timeout: 30_000, headers: dados ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(dados) } : {} }, (res) => {
        const partes = [];
        let total = 0;
        res.on('data', (b) => {
          total += b.length;
          if (total > LIMITE) return r.destroy(new Error('resposta acima de 10 MB'));
          partes.push(b);
        });
        res.on('end', () => ok({ status: res.statusCode, json: JSON.parse(Buffer.concat(partes).toString('utf8') || 'null') }));
      });
      r.on('timeout', () => r.destroy(new Error('prazo de 30 s esgotado')));
      r.on('error', erro);
      r.end(dados);
    });
  const gz = (xml) => gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
  return {
    async emitir(n) {
      const r = await chamar('POST', '/nfse', { dpsXmlGZipB64: gz(corpoDps(n)) });
      if (r.status !== 201) throw new Error(`HTTP ${r.status}`);
      return r.json.chaveAcesso;
    },
    async consultar(chave) {
      return JSON.stringify((await chamar('GET', `/nfse/${chave}`)).json);
    },
    async cancelar(chave) {
      const ped = `<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infPedReg Id="PRE${chave}101101"><chNFSe>${chave}</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc></e101101></infPedReg></pedRegEvento>`;
      const r = await chamar('POST', `/nfse/${chave}/eventos`, { pedidoRegistroEventoXmlGZipB64: gz(ped) });
      if (r.status !== 201) throw new Error(`HTTP ${r.status}`);
    },
    fechar: () => agent.destroy(),
  };
}
