// Spike da S0: monta uma DPS v1.02 mínima, assina com o assinador nativo e,
// com --enviar, manda para a PRODUÇÃO RESTRITA (homologação, sem efeito fiscal).
//
//   node scripts/spike-emitir.ts [--enviar [--ciclo] [--substituir]] [--alg sha1|sha256] [--nacional] [--com-indop] [--sem-ibscbs] [--montar] [--revogacao]
//
// --substituir: depois de emitir, emite uma substituta (grupo subst), confere o
// evento e105102 na original, reenvia a substituta e tenta substituir de novo.
// --revogacao: confere também a revogação do certificado da SEFIN (LCR, com OCSP
// de reserva) a cada resposta assinada.
// --montar: monta a mesma DPS pelo montarDps, confere campo a campo contra a
// montada à mão (imprime só os caminhos que divergirem) e envia a do montador.
// --ciclo: depois de emitir, reenvia a mesma DPS (recuperação idempotente),
// consulta DPS e NFS-e, cancela a nota e consulta o evento.
//
// Padrão: exportação para um cliente fictício nos EUA. --nacional exige um
// tomador real em NFSE_SPIKE_TOMADOR (CNPJ conferido no cadastro da Receita).
//
// Lê NFSE_CERT_ARQUIVO e NFSE_CERT_SENHA de .env.local e os dados do prestador
// de NFSE_PREST_* (veja .env.local.example). Grava os XMLs em spike-out/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { carregarCertificado } from '../packages/core/src/cert/index.ts';
import { gerarDps, gerarPedidoEvento, idDps, type V102 } from '../packages/core/src/dps/index.ts';
import { montarDps } from '../packages/core/src/dps/montar.ts';
import { criarClienteSefin, ErroSefin } from '../packages/core/src/sefin/index.ts';
import { explicarErros } from '../packages/core/src/erros/index.ts';
import type { AlgoritmoAssinatura } from '../packages/core/src/sign/xmldsig.ts';

const raiz = join(import.meta.dirname, '..');
const env = Object.fromEntries(
  readFileSync(join(raiz, '.env.local'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2]!.replace(/^(['"])(.*)\1$/, '$2')]),
) as Record<string, string | undefined>;
Object.assign(env, Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('NFSE_'))));

const enviar = process.argv.includes('--enviar');
function obrigatorio(nome: string): string {
  const v = env[nome];
  if (!v) throw new Error(`defina ${nome} no .env.local (modo --nacional)`);
  return v;
}
const exportacao = !process.argv.includes('--nacional');
const algIdx = process.argv.indexOf('--alg');
const alg = (algIdx >= 0 ? process.argv[algIdx + 1] : 'sha256') as AlgoritmoAssinatura;

const cert = await carregarCertificado({ arquivo: env.NFSE_CERT_ARQUIVO!, senha: env.NFSE_CERT_SENHA ?? '' });
const cnpj = cert.cnpj!;
const municipio = env.NFSE_PREST_MUNICIPIO;
if (!municipio || !/^\d{7}$/.test(municipio)) throw new Error('defina NFSE_PREST_MUNICIPIO (código IBGE, 7 dígitos) no .env.local');
const serie = env.NFSE_SPIKE_SERIE ?? '900';
// Número novo a cada execução, para não colidir com DPS anteriores da série.
const numero = String(Math.floor(Date.now() / 1000) % 1_000_000_000);

const agora = new Date(Date.now() - 30_000); // folga: a SEFIN rejeita dhEmi no futuro
const dhEmi = new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + '-03:00';
const dCompet = dhEmi.slice(0, 10);
const id = idDps({ municipio, inscricao: cnpj, serie, numero });

const tomador: V102.TCInfoPessoa = exportacao
  ? // Exportação para um cliente fictício nos EUA: NIF não é conferido em cadastro.
    {
      NIF: '123456789',
      xNome: 'NFSE-LITE TEST CLIENT INC',
      end: { endExt: { cPais: 'US', cEndPost: '10001', xCidade: 'New York', xEstProvReg: 'NY' }, xLgr: 'Test Street', nro: '1', xBairro: 'NI' },
    }
  : // Nacional: o CNPJ do tomador é conferido no cadastro da Receita (E0244) e não pode ser o prestador (E0202).
    {
      CNPJ: obrigatorio('NFSE_SPIKE_TOMADOR'),
      xNome: obrigatorio('NFSE_SPIKE_TOMADOR_NOME'),
      end: {
        endNac: { cMun: obrigatorio('NFSE_SPIKE_TOMADOR_MUNICIPIO'), CEP: obrigatorio('NFSE_SPIKE_TOMADOR_CEP') },
        xLgr: obrigatorio('NFSE_SPIKE_TOMADOR_LGR'),
        nro: env.NFSE_SPIKE_TOMADOR_NRO ?? 'S/N',
        xCpl: env.NFSE_SPIKE_TOMADOR_CPL,
        xBairro: obrigatorio('NFSE_SPIKE_TOMADOR_BAIRRO'),
      },
    };

const opSimpNac = (env.NFSE_PREST_OPSIMPNAC ?? '3') as V102.TSOpSimpNac;
const infDPS: V102.TCInfDPS = {
  Id: id,
  tpAmb: '2',
  dhEmi,
  verAplic: 'nfse-lite-0.0.0',
  serie,
  nDPS: numero,
  dCompet,
  tpEmit: '1',
  finNFSe: '0',
  cLocEmi: municipio,
  prest: { CNPJ: cnpj, IM: env.NFSE_PREST_IM, regTrib: { opSimpNac, regApTribSN: opSimpNac === '3' ? '1' : undefined, regEspTrib: '0' } },
  toma: tomador,
  indDest: '0',
  serv: {
    locPrest: { cLocPrestacao: exportacao ? municipio : (env.NFSE_SPIKE_LOCPREST ?? municipio) },
    cServ: {
      cTribNac: exportacao ? '010101' : obrigatorio('NFSE_SPIKE_CTRIBNAC'),
      cNBS: exportacao ? '115022000' : obrigatorio('NFSE_SPIKE_NBS'),
      xDescServ: 'Teste de integração do nfse-lite (produção restrita).',
    },
    // transfronteiriço, USD
    comExt: exportacao
      ? { mdPrestacao: '1', vincPrest: '0', tpMoeda: '840', mecAFComexP: '01', mecAFComexT: '01', movTempBens: '1', mdic: '0' }
      : undefined,
  },
  valores: {
    vServPrest: { vServ: '5.00' },
    trib: {
      tribMun: { tribISSQN: exportacao ? '3' : '1', cPaisResult: exportacao ? 'US' : undefined, tpRetISSQN: '1' },
      totTrib: opSimpNac === '3' ? { pTotTribSN: '2.00' } : { indTotTrib: '0' },
    },
  },
  IBSCBS: process.argv.includes('--sem-ibscbs')
    ? undefined // para conferir a E0855 (grupo obrigatório desde a competência 01/10/2026)
    : exportacao
      ? // Imunidade na exportação. cIndOp só com --com-indop (a NT 009 o dispensa para CST 410).
        { cIndOp: process.argv.includes('--com-indop') ? '100302' : undefined, valores: { trib: { CST: '410', cClassTrib: '410004' } } }
      : { cIndOp: '100301', valores: { trib: { CST: '000', cClassTrib: '000001' } } },
};

if (process.argv.includes('--montar')) {
  const t = infDPS.toma!;
  const montada = montarDps({
    ambiente: 'producaoRestrita',
    prestador: { cnpj, im: env.NFSE_PREST_IM, municipio, opSimpNac },
    tomador: exportacao
      ? { nif: '123456789', nome: t.xNome, endereco: { pais: 'US', codigoPostal: '10001', cidade: 'New York', estado: 'NY', logradouro: 'Test Street', numero: '1', bairro: 'NI' } }
      : {
          cnpj: obrigatorio('NFSE_SPIKE_TOMADOR'),
          nome: t.xNome,
          endereco: {
            municipio: obrigatorio('NFSE_SPIKE_TOMADOR_MUNICIPIO'),
            cep: obrigatorio('NFSE_SPIKE_TOMADOR_CEP'),
            logradouro: obrigatorio('NFSE_SPIKE_TOMADOR_LGR'),
            numero: env.NFSE_SPIKE_TOMADOR_NRO ?? 'S/N',
            complemento: env.NFSE_SPIKE_TOMADOR_CPL,
            bairro: obrigatorio('NFSE_SPIKE_TOMADOR_BAIRRO'),
          },
        },
    serie,
    numero,
    servico: {
      cTribNac: infDPS.serv.cServ.cTribNac,
      cNBS: infDPS.serv.cServ.cNBS,
      descricao: infDPS.serv.cServ.xDescServ,
      municipioPrestacao: infDPS.serv.locPrest.cLocPrestacao,
      comExt: infDPS.serv.comExt,
    },
    valores: {
      servico: '5.00',
      issqn: { tributacao: exportacao ? '3' : '1', paisResultado: exportacao ? 'US' : undefined },
      totalTributos: infDPS.valores.trib!.totTrib,
    },
    ibscbs: infDPS.IBSCBS,
    emissao: agora,
    versaoAplicativo: infDPS.verAplic,
  });
  // Compara sem imprimir valores (podem ser dados reais do .env.local).
  const plano = (o: unknown, pre = ''): Map<string, string> =>
    new Map(
      o && typeof o === 'object'
        ? Object.entries(o).flatMap(([k, v]) => (v === undefined ? [] : [...plano(v, `${pre}${pre ? '.' : ''}${k}`)]))
        : [[pre, JSON.stringify(o)]],
    );
  const [a, b] = [plano(infDPS), plano(montada)];
  const divergem = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
  console.log({ montar: divergem.length ? { divergem } : 'igual à montada à mão' });
  if (divergem.length) process.exit(1);
  Object.assign(infDPS, montada);
}

const t0 = performance.now();
const xml = await gerarDps('1.02', infDPS, { certificado: cert, algoritmo: alg });
const assinarMs = performance.now() - t0;

const saida = join(raiz, 'spike-out');
mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, `${id}.xml`), xml);
console.log({ id, alg, validarEAssinarMs: +assinarMs.toFixed(2), bytes: xml.length, arquivo: `spike-out/${id}.xml` });

if (!enviar) process.exit(0);

const sefin = criarClienteSefin({
  certificado: cert,
  ambiente: 'producaoRestrita',
  assinatura: { revogacao: process.argv.includes('--revogacao') },
});
const ms = (t: number) => Math.round(performance.now() - t);
try {
  let t = performance.now();
  const nota = await sefin.emitir(xml);
  writeFileSync(join(saida, `${id}.nfse.xml`), nota.nfseXml);
  const { nfseXml: _x, ...resumo } = nota;
  console.dir({ emitir: { ms: ms(t), ...resumo } }, { depth: 4 });

  if (process.argv.includes('--substituir')) {
    // Substituição: nova DPS (outro número) com o grupo subst apontando para a nota.
    const numero2 = String(Number(numero) + 1);
    const id2 = idDps({ municipio, inscricao: cnpj, serie, numero: numero2 });
    const substituta: V102.TCInfDPS = {
      ...infDPS,
      Id: id2,
      nDPS: numero2,
      subst: { chSubstda: nota.chaveAcesso, cMotivo: '99', xMotivo: 'Substituicao de teste do nfse-lite na producao restrita.' },
    };
    const xml2 = await gerarDps('1.02', substituta, { certificado: cert, algoritmo: alg });
    writeFileSync(join(saida, `${id2}.xml`), xml2);
    t = performance.now();
    const nova = await sefin.substituir(xml2);
    writeFileSync(join(saida, `${id2}.nfse.xml`), nova.nfseXml);
    if (nova.evento) writeFileSync(join(saida, `${id}.e105102.xml`), nova.evento.eventoXml);
    console.log({
      substituir: { ms: ms(t), recuperada: nova.recuperada, outraChave: nova.chaveAcesso !== nota.chaveAcesso, eventoNaOriginal: !!nova.evento, bytesEvento: nova.evento?.eventoXml.length },
    });
    t = performance.now();
    const reenvio = await sefin.substituir(xml2);
    console.log({ reenvioSubstituta: { ms: ms(t), recuperada: reenvio.recuperada, mesmaChave: reenvio.chaveAcesso === nova.chaveAcesso } });
    // Substituir de novo a mesma original: deve ser recusado.
    const numero3 = String(Number(numero) + 2);
    const id3 = idDps({ municipio, inscricao: cnpj, serie, numero: numero3 });
    try {
      await sefin.substituir(await gerarDps('1.02', { ...substituta, Id: id3, nDPS: numero3 }, { certificado: cert, algoritmo: alg }));
      console.log({ segundaSubstituicao: 'ACEITA (inesperado)' });
    } catch (e) {
      console.log({ segundaSubstituicao: e instanceof ErroSefin ? (await explicarErros(e)).map((m) => `${m.codigo}: ${m.descricao.slice(0, 120)}`) : String(e) });
    }
  }

  if (process.argv.includes('--ciclo')) {
    // Ciclo completo: reenvio idempotente, consultas, cancelamento.
    t = performance.now();
    const reenvio = await sefin.emitir(xml);
    console.log({ reenvioMesmaDps: { ms: ms(t), recuperada: reenvio.recuperada, mesmaChave: reenvio.chaveAcesso === nota.chaveAcesso } });
    t = performance.now();
    console.log({ existeDps: await sefin.existeDps(id), ms: ms(t) });
    t = performance.now();
    console.log({ consultarDps: await sefin.consultarDps(id), ms: ms(t) });
    t = performance.now();
    const consulta = await sefin.consultarNfse(nota.chaveAcesso);
    console.log({ consultarNfse: { ms: ms(t), mesmoXml: consulta?.nfseXml === nota.nfseXml } });

    const dhEvento = new Date(Date.now() - 30_000 - 3 * 3600_000).toISOString().slice(0, 19) + '-03:00';
    const pedido = await gerarPedidoEvento(
      '1.02',
      {
        Id: `PRE${nota.chaveAcesso}101101`,
        tpAmb: '2',
        verAplic: 'nfse-lite-0.0.0',
        dhEvento,
        CNPJAutor: cnpj,
        chNFSe: nota.chaveAcesso,
        e101101: { xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: 'Nota de teste do nfse-lite na producao restrita.' },
      },
      { certificado: cert, algoritmo: alg },
    );
    writeFileSync(join(saida, `${id}.cancelamento.xml`), pedido);
    t = performance.now();
    const ev = await sefin.registrarEvento(nota.chaveAcesso, pedido);
    writeFileSync(join(saida, `${id}.evento.xml`), ev.eventoXml);
    console.log({ cancelar: { ms: ms(t), bytes: ev.eventoXml.length, recuperado: ev.recuperado } });
    t = performance.now();
    const ev2 = await sefin.registrarEvento(nota.chaveAcesso, pedido);
    console.log({ reenvioMesmoPedido: { ms: ms(t), recuperado: ev2.recuperado, mesmoXml: ev2.eventoXml === ev.eventoXml } });
    t = performance.now();
    const cons = await sefin.consultarEvento(nota.chaveAcesso, 101101);
    console.log({ consultarEvento: { ms: ms(t), mesmoXml: cons?.eventoXml === ev.eventoXml, encontrado: !!cons } });
    t = performance.now();
    const naoHa = await sefin.consultarEvento(nota.chaveAcesso, 105102);
    console.log({ consultarEventoInexistente: { ms: ms(t), resultado: naoHa } });
  }
} catch (e) {
  console.dir(e instanceof ErroSefin ? { erro: e.name, status: e.status, erros: await explicarErros(e) } : e, { depth: 5 });
  process.exitCode = 1;
} finally {
  sefin.fechar();
}
