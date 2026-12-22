import { test } from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { request } from 'node:https';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { gerarCertificados, iniciarMock } from '../src/index.ts';
import { assinado } from './assinado.ts';

const gz = (s: string) => gzipSync(Buffer.from(s)).toString('base64');
const ID = 'DPS355030821234567800019500900000000000000001';

/** Certificado de cliente ICP-Brasil "de mentira": CN termina em :CNPJ. Gerado pelo próprio mock. */
function clienteFalso(cnpj = '12345678000195') {
  const c = gerarCertificados([`EMPRESA DE TESTE LTDA:${cnpj}`], 30, 'cliente');
  return { key: c.key, cert: c.cert };
}

function chamar(url: string, ca: string, metodo: string, caminho: string, corpo?: unknown, cliente: { key?: string; cert?: string } = clienteFalso()) {
  return new Promise<{ status: number; json: any; texto: string }>((ok, erro) => {
    const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
    const req = request(new URL(caminho, url), { method: metodo, ca, ...cliente, headers: dados ? { 'Content-Type': 'application/json' } : {} }, (res) => {
      const p: Buffer[] = [];
      res.on('data', (b) => p.push(b));
      res.on('end', () => {
        const texto = Buffer.concat(p).toString('utf8');
        let json: unknown = null;
        try {
          json = JSON.parse(texto);
        } catch {}
        ok({ status: res.statusCode ?? 0, json, texto });
      });
    });
    req.on('error', erro);
    req.end(dados);
  });
}

test('gera CA e certificado de servidor válidos, sem OpenSSL', () => {
  const t0 = performance.now();
  const c = gerarCertificados(['localhost', '127.0.0.1', 'mock.interno']);
  assert.ok(performance.now() - t0 < 200);
  const ca = new X509Certificate(c.ca);
  const srv = new X509Certificate(c.cert);
  assert.equal(ca.ca, true);
  assert.ok(ca.verify(ca.publicKey));
  assert.equal(srv.ca, false);
  assert.ok(srv.verify(ca.publicKey));
  assert.ok(srv.checkIssued(ca));
  assert.equal(srv.checkHost('mock.interno'), 'mock.interno');
  assert.equal(srv.checkIP('127.0.0.1'), '127.0.0.1');
  assert.deepEqual(srv.keyUsage, ['1.3.6.1.5.5.7.3.1']);
  assert.ok(new Date(srv.validTo).getTime() > Date.now() + 300 * 86_400_000);
  assert.throws(() => gerarCertificados(['::1']), RangeError);
});

test('emite, consulta e cancela com qualquer certificado de cliente; sem certificado, 401', async () => {
  const mock = await iniciarMock();
  try {
    const dps = assinado('DPS', 'infDPS', ID, '<x></x>');
    const r = await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(dps) });
    assert.equal(r.status, 201);
    const chave: string = r.json.chaveAcesso;
    assert.match(gunzipSync(Buffer.from(r.json.nfseXmlGZipB64, 'base64')).toString(), new RegExp(`<infNFSe Id="NFS${chave}">.*${ID}`));
    assert.equal(r.json.idDps, `NFS${chave}`, 'como a real: idDps traz o Id da NFS-e');
    assert.equal((await chamar(mock.url, mock.ca, 'GET', `/dps/${ID.slice(3)}`)).json.chaveAcesso, chave);
    for (const prefixo of ['/SefinNacional', '/API/SefinNacional', '/sefinNacional', '/v2'])
      assert.equal((await chamar(mock.url, mock.ca, 'GET', `${prefixo}/dps/${ID.slice(3)}`)).json.chaveAcesso, chave, prefixo);
    assert.equal((await chamar(mock.url, mock.ca, 'GET', `/dps/${ID}`)).json.erro.codigo, 'E2400');
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(dps) })).json.erros[0].Codigo, 'E0014');
    // Sem certificado de cliente.
    assert.equal((await chamar(mock.url, mock.ca, 'GET', `/nfse/${chave}`, undefined, {})).status, 401);
    // A CA sai sem certificado de cliente.
    const ca = await chamar(mock.url, mock.ca, 'GET', '/__mock/ca', undefined, {});
    assert.equal(ca.texto, mock.ca);
  } finally {
    await mock.fechar();
  }
});

test('com a conferência, tag dentro de CDATA é texto: não vira substituição', async () => {
  const mock = await iniciarMock();
  try {
    const subst = `<subst><chSubstda>${'1'.repeat(50)}</chSubstda><cMotivo>01</cMotivo></subst>`;
    // Forma canônica: o CDATA vira texto escapado (é isso que a assinatura cobre).
    const canonico = `<infDPS xmlns="http://www.sped.fazenda.gov.br/nfse" Id="${ID}"><xOutInf>${subst.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</xOutInf></infDPS>`;
    const dps = assinado('DPS', 'infDPS', ID, '', { canonico, xmlInf: `<infDPS Id="${ID}"><xOutInf><![CDATA[${subst}]]></xOutInf></infDPS>` });
    const r = await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(dps) });
    assert.equal(r.status, 201, JSON.stringify(r.json));
  } finally {
    await mock.fechar();
  }
});

test('pedido de evento: Id no padrão do XSD, com a chave e o tipo do pedido', async () => {
  const mock = await iniciarMock();
  try {
    const chave: string = (await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(assinado('DPS', 'infDPS', ID, '<x></x>')) })).json.chaveAcesso;
    const pedido = (id: string) => ({ pedidoRegistroEventoXmlGZipB64: gz(assinado('pedRegEvento', 'infPedReg', id, '<e101101><xDesc>Cancelamento</xDesc></e101101>')) });
    const outraChave = chave.slice(0, -1) + (chave.endsWith('0') ? '1' : '0');
    for (const id of ['x', `PRE${outraChave}101101`, `PRE${chave}105102`]) {
      const r = await chamar(mock.url, mock.ca, 'POST', `/nfse/${chave}/eventos`, pedido(id));
      assert.equal(r.json.erro?.Codigo, 'E1235', id);
    }
    const sem = await chamar(mock.url, mock.ca, 'POST', `/nfse/${chave}/eventos`, { pedidoRegistroEventoXmlGZipB64: gz(`<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse"><infPedReg Id="PRE${chave}101101"><e101101></e101101></infPedReg></pedRegEvento>`) });
    assert.equal(sem.json.erro?.Codigo, 'E0717');
    assert.equal((await chamar(mock.url, mock.ca, 'POST', `/nfse/${chave}/eventos`, pedido(`PRE${chave}101101`))).status, 201);
  } finally {
    await mock.fechar();
  }
});

test('com a conferência, comentário (fora da digest) é recusado: nada que o mock lê fica sem assinatura', async () => {
  const mock = await iniciarMock();
  try {
    const falso = `${ID.slice(0, -1)}9`;
    const dps = assinado('DPS', 'infDPS', ID, '<x></x>', { xmlInf: `<!-- <infDPS Id="${falso}"> --><infDPS Id="${ID}"><x></x></infDPS>` });
    const r = await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(dps) });
    assert.equal(r.json.erros?.[0]?.Codigo, 'E1235');
    assert.equal(mock.notas.size, 0);
  } finally {
    await mock.fechar();
  }
});

test('aceita infDPS com prefixo de namespace e aspas simples', async () => {
  const mock = await iniciarMock({ conferirAssinatura: false });
  try {
    const dps = `<nf:DPS xmlns:nf="http://www.sped.fazenda.gov.br/nfse"><nf:infDPS versao='1.02' Id='${ID}'/></nf:DPS>`;
    const r = await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(dps) });
    assert.equal(r.status, 201);
    // Mas não um "Id" que é só fim de outro atributo.
    const falso = `<DPS><infDPS dataId="${ID}"/></DPS>`;
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(falso) })).json.erros[0].Codigo, 'E1235');
  } finally {
    await mock.fechar();
  }
});

test('ADN: CNPJ da consulta com dígito verificador errado é E2246', async () => {
  const mock = await iniciarMock();
  try {
    for (const cnpj of ['00000000000000', '12345678000196', '1234567800019'])
      assert.equal((await chamar(mock.url, mock.ca, 'GET', `/contribuintes/DFe/0?cnpjConsulta=${cnpj}`)).json.Erros[0].Codigo, 'E2246', cnpj);
    assert.equal((await chamar(mock.url, mock.ca, 'GET', '/contribuintes/DFe/0?cnpjConsulta=12345678000195')).json.Erros[0].Codigo, 'E2220');
  } finally {
    await mock.fechar();
  }
});

test('ADN: E2241 para chave de outro contribuinte, pelo CNPJ do CN do certificado de cliente', async () => {
  const mock = await iniciarMock({ conferirAssinatura: false });
  try {
    const dps = `<DPS><infDPS Id="${ID}"/></DPS>`;
    const chave: string = (await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: gz(dps) })).json.chaveAcesso;
    assert.equal((await chamar(mock.url, mock.ca, 'GET', `/contribuintes/NFSe/${chave}/Eventos`)).status, 200);
    const outro = await chamar(mock.url, mock.ca, 'GET', `/contribuintes/NFSe/${chave}/Eventos`, undefined, clienteFalso('11222333000181'));
    assert.equal(outro.json.Erros[0].Codigo, 'E2241');
  } finally {
    await mock.fechar();
  }
});

test('rotas de controle: falhar, rejeitar, estado, limpar; entradas inválidas são 400', async () => {
  const mock = await iniciarMock({ conferirAssinatura: false });
  try {
    const dps = (n: number) => gz(`<DPS><infDPS Id="${ID.slice(0, -1)}${n}"/></DPS>`);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/__mock/falhar', { rota: 'POST /nfse', falhas: ['503'] })).status, 204);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: dps(1) })).status, 503);
    // A falha agendada para POST /nfse vale também com o prefixo oficial.
    await chamar(mock.url, mock.ca, 'POST', '/__mock/falhar', { rota: 'POST /nfse', falhas: ['503'] });
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/SefinNacional/nfse', { dpsXmlGZipB64: dps(1) })).status, 503);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/__mock/rejeitar', { erros: [{ Codigo: 'E0187', Descricao: 'x' }], vezes: 1 })).status, 204);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: dps(2) })).json.erros[0].Codigo, 'E0187');
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: dps(3) })).status, 201);
    assert.deepEqual((await chamar(mock.url, mock.ca, 'GET', '/__mock/estado')).json, { notas: 1, eventos: 0, distribuidos: 1, chamadas: 8 });
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/__mock/limpar')).status, 204);
    assert.equal((await chamar(mock.url, mock.ca, 'GET', '/__mock/estado')).json.notas, 0);
    for (const corpo of [{ rota: 'POST /nfse', falhas: ['explodir'] }, { rota: 'qualquer', falhas: ['503'] }, {}])
      assert.equal((await chamar(mock.url, mock.ca, 'POST', '/__mock/falhar', corpo)).status, 400);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/__mock/rejeitar', { erros: [{ Codigo: 1 }] })).status, 400);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', [1, 2])).status, 400);
    assert.equal((await chamar(mock.url, mock.ca, 'POST', '/nfse', { dpsXmlGZipB64: 'não é gzip' })).status, 500);
  } finally {
    await mock.fechar();
  }
});

test('corpo enviado devagar demais é cortado pelo prazo da requisição', async () => {
  const mock = await iniciarMock({ prazoMs: 500 });
  try {
    const { connect } = await import('node:tls');
    const c = clienteFalso();
    const porta = Number(new URL(mock.url).port);
    const inicio = Date.now();
    const fechou = await new Promise<boolean>((ok) => {
      const s = connect({ host: '127.0.0.1', port: porta, servername: 'localhost', ca: mock.ca, key: c.key, cert: c.cert }, () => {
        s.write('POST /nfse HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{');
      });
      s.on('data', () => {});
      s.on('close', () => ok(true));
      s.on('error', () => {});
      setTimeout(() => ok(false), 5_000).unref();
    });
    assert.ok(fechou, 'a conexão deveria ser encerrada');
    assert.ok(Date.now() - inicio < 3_000);
  } finally {
    await mock.fechar();
  }
});

test('com caClientes, certificado de outra CA nem conecta', async () => {
  const conhecido = gerarCertificados(['EMPRESA:12345678000195'], 30, 'cliente');
  const mock = await iniciarMock({ caClientes: conhecido.ca });
  try {
    assert.equal((await chamar(mock.url, mock.ca, 'GET', '/__mock/estado', undefined, { key: conhecido.key, cert: conhecido.cert })).status, 200);
    await assert.rejects(chamar(mock.url, mock.ca, 'GET', '/__mock/estado', undefined, clienteFalso()));
  } finally {
    await mock.fechar();
  }
});

test('CLI com --ca-clientes: só a CA informada entra', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nfse-lite-mock-'));
  const conhecido = gerarCertificados(['EMPRESA:12345678000195'], 30, 'cliente');
  writeFileSync(join(dir, 'clientes.pem'), conhecido.ca);
  const p = spawn(process.execPath, [join(import.meta.dirname, '..', 'src', 'cli.ts'), '--porta', '0', '--ca', join(dir, 'ca.pem'), '--ca-clientes', join(dir, 'clientes.pem')], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const { url, saida } = await subiu(p);
    assert.doesNotMatch(saida, /Aviso/);
    const pem = readFileSync(join(dir, 'ca.pem'), 'utf8');
    assert.equal((await chamar(url, pem, 'GET', '/__mock/estado', undefined, { key: conhecido.key, cert: conhecido.cert })).status, 200);
    await assert.rejects(chamar(url, pem, 'GET', '/__mock/estado'));
  } finally {
    p.kill('SIGTERM');
  }
});

function subiu(p: ReturnType<typeof spawn>): Promise<{ url: string; saida: string }> {
  return new Promise((ok, erro) => {
    let saida = '';
    p.stdout!.on('data', (b) => {
      saida += b;
      const m = /em (https:\/\/\S+)/.exec(saida);
      if (m && saida.includes('CA do servidor')) setTimeout(() => ok({ url: m[1]!, saida }), 50);
    });
    p.once('exit', (c) => erro(new Error(`CLI saiu com ${c}`)));
  });
}

test('CLI: sobe, grava a CA e responde', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nfse-lite-mock-'));
  const ca = join(dir, 'ca.pem');
  const p = spawn(process.execPath, [join(import.meta.dirname, '..', 'src', 'cli.ts'), '--porta', '0', '--ca', ca], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const url = await new Promise<string>((ok, erro) => {
      let saida = '';
      p.stdout.on('data', (b) => {
        saida += b;
        const m = /em (https:\/\/\S+)/.exec(saida);
        if (m && saida.includes('CA do servidor')) ok(m[1]!);
      });
      p.once('exit', (c) => erro(new Error(`CLI saiu com ${c}`)));
    });
    const pem = readFileSync(ca, 'utf8');
    assert.equal((await chamar(url, pem, 'GET', '/__mock/estado')).status, 200);
  } finally {
    p.kill('SIGTERM');
  }
});
