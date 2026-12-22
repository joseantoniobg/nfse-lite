// A mesma nota para todos os SDKs (dados fictícios): serviço nacional, prestador
// do Simples Nacional, tomador com CNPJ. Cada adaptador converte para o formato do seu SDK.
export const NOTA = {
  municipio: '3550308',
  serie: '900',
  dhEmi: '2026-12-21T18:00:00-03:00',
  dCompet: '2026-12-21',
  prestador: { cnpj: '12345678000195', im: '12345', opSimpNac: '3', regApTribSN: '1', regEspTrib: '0' },
  tomador: {
    cnpj: '11222333000181',
    nome: 'TOMADOR DE TESTE LTDA',
    email: 'tomador@example.com',
    endereco: { cMun: '3550308', cep: '01001000', logradouro: 'Rua de Teste', numero: '100', bairro: 'Centro' },
  },
  servico: { cTribNac: '010101', cNBS: '115022000', descricao: 'Desenvolvimento de software sob encomenda.', valor: '1000.00' },
  tributos: { tribISSQN: '1', tpRetISSQN: '1', pTotTribSN: '6.00' },
};

/** Id da DPS: "DPS" + município (7) + 2 (CNPJ) + CNPJ (14) + série (5) + número (15). */
export const idDps = (n) => `DPS${NOTA.municipio}2${NOTA.prestador.cnpj}${NOTA.serie.padStart(5, '0')}${String(n).padStart(15, '0')}`;

/** A NOTA no formato do leiaute 1.02 (o que o nfse-lite recebe). */
export function dpsNacional(n) {
  const { prestador: p, tomador: t, servico: s, tributos: tr } = NOTA;
  return {
    Id: idDps(n),
    tpAmb: '2',
    dhEmi: NOTA.dhEmi,
    verAplic: 'bench',
    serie: NOTA.serie,
    nDPS: String(n),
    dCompet: NOTA.dCompet,
    tpEmit: '1',
    finNFSe: '0',
    cLocEmi: NOTA.municipio,
    prest: { CNPJ: p.cnpj, IM: p.im, regTrib: { opSimpNac: p.opSimpNac, regApTribSN: p.regApTribSN, regEspTrib: p.regEspTrib } },
    toma: {
      CNPJ: t.cnpj,
      xNome: t.nome,
      end: { endNac: { cMun: t.endereco.cMun, CEP: t.endereco.cep }, xLgr: t.endereco.logradouro, nro: t.endereco.numero, xBairro: t.endereco.bairro },
      email: t.email,
    },
    indDest: '0',
    serv: { locPrest: { cLocPrestacao: NOTA.municipio }, cServ: { cTribNac: s.cTribNac, cNBS: s.cNBS, xDescServ: s.descricao } },
    valores: {
      vServPrest: { vServ: s.valor },
      trib: { tribMun: { tribISSQN: tr.tribISSQN, tpRetISSQN: tr.tpRetISSQN }, totTrib: { pTotTribSN: tr.pTotTribSN } },
    },
  };
}

/** Versão instalada de um pacote no node_modules do adaptador (sem depender do "exports" dele). */
export async function versaoDe(urlAdaptador, pacote) {
  const { readFileSync } = await import('node:fs');
  return JSON.parse(readFileSync(new URL(`./node_modules/${pacote}/package.json`, urlAdaptador), 'utf8')).version;
}
