// nfse-lite: o pacote como sai do `npm pack` (o mesmo que o usuário instala).
import { carregarCertificado } from 'nfse-lite/cert';
import { gerarDps, gerarPedidoEvento } from 'nfse-lite/dps';
import { compactar, criarClienteSefin } from 'nfse-lite/sefin';
import { dpsNacional, versaoDe } from '../dados.mjs';

export const nome = 'nfse-lite';
export const escopo = { validaXsd: 'validador gerado dos XSDs', pdf: false, leiaute: '1.02' };

export const versao = () => versaoDe(import.meta.url, 'nfse-lite');

export const carregar = (pfx, senha) => carregarCertificado({ pfx, senha });

const montar = (certificado, n) => gerarDps('1.02', dpsNacional(n), { certificado });

export async function dps(certificado, n) {
  return compactar(await montar(certificado, n));
}

export async function cliente(certificado, { url, ca }) {
  const sefin = criarClienteSefin({ certificado, ambiente: 'producaoRestrita', url, ca, assinatura: { raizes: [ca] } });
  return {
    async emitir(n) {
      return (await sefin.emitir(await montar(certificado, n))).chaveAcesso;
    },
    async consultar(chave) {
      return (await sefin.consultarNfse(chave)).nfseXml;
    },
    async cancelar(chave) {
      const pedido = await gerarPedidoEvento(
        '1.02',
        {
          Id: `PRE${chave}101101`,
          tpAmb: '2',
          verAplic: 'bench',
          dhEvento: '2026-12-21T18:00:00-03:00',
          CNPJAutor: '12345678000195',
          chNFSe: chave,
          e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Cancelamento do benchmark do nfse-lite.' },
        },
        { certificado },
      );
      await sefin.registrarEvento(chave, pedido);
    },
    fechar: () => sefin.fechar(),
  };
}
