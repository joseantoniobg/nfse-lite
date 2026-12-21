// Exemplos de DPS (dados fictícios) compartilhados pelos testes.
import type { TCInfDPS } from '../src/schema/generated/v1_02.types.ts';

/** DPS v1.02 de exportação (dados fictícios), no formato do leiaute. */
export const dpsExportacao: TCInfDPS = {
  Id: 'DPS355030821234567800019500900000000000000001',
  tpAmb: '2',
  dhEmi: '2026-12-21T18:00:00-03:00',
  verAplic: 'nfse-lite-teste',
  serie: '900',
  nDPS: '1',
  dCompet: '2026-12-21',
  tpEmit: '1',
  finNFSe: '0',
  cLocEmi: '3550308',
  prest: { CNPJ: '12345678000195', IM: '12345', regTrib: { opSimpNac: '3', regApTribSN: '1', regEspTrib: '0' } },
  toma: {
    NIF: '123456789',
    xNome: 'TEST CLIENT INC',
    end: { endExt: { cPais: 'US', cEndPost: '10001', xCidade: 'New York', xEstProvReg: 'NY' }, xLgr: 'Test Street', nro: '1', xBairro: 'NI' },
  },
  indDest: '0',
  serv: {
    locPrest: { cLocPrestacao: '3550308' },
    cServ: { cTribNac: '010101', cNBS: '115022000', xDescServ: 'Desenvolvimento de software sob encomenda & "suporte" <mensal>.' },
    comExt: { mdPrestacao: '1', vincPrest: '0', tpMoeda: '840', mecAFComexP: '01', mecAFComexT: '01', movTempBens: '1', mdic: '0' },
  },
  valores: {
    vServPrest: { vServ: '5000.00' },
    trib: { tribMun: { tribISSQN: '3', cPaisResult: 'US', tpRetISSQN: '1' }, totTrib: { pTotTribSN: '2.00' } },
  },
  IBSCBS: { valores: { trib: { CST: '410', cClassTrib: '410004' } } },
};

/** A mesma exportação no leiaute v1.01 (o da produção em /SefinNacional). */
const { finNFSe: _f, indDest: _i, IBSCBS: _b, ...base101 } = dpsExportacao;
export const dpsExportacao101 = {
  ...base101,
  serv: { ...dpsExportacao.serv, comExt: { ...dpsExportacao.serv.comExt!, vServMoeda: '1000.00' } },
  IBSCBS: { finNFSe: '0', cIndOp: '100302', indDest: '0', valores: { trib: { gIBSCBS: { CST: '410', cClassTrib: '410004' } } } },
};
