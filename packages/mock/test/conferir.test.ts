import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, sign } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonicaDe, conferir } from '../src/conferir.ts';
import { gerarAssinante } from '../src/index.ts';
import { assinado } from './assinado.ts';

const NFSE = 'http://www.sped.fazenda.gov.br/nfse';
const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const ID = 'DPS355030821234567800019500900000000000000001';
/** O código do erro, ou undefined se conferiu. */
const codigo = (r: ReturnType<typeof conferir>) => ('Codigo' in r ? r.Codigo : undefined);
const complemento = (r: ReturnType<typeof conferir>) => ('Codigo' in r ? r.Complemento : undefined);
const temXmllint = spawnSync('xmllint', ['--version']).status === 0;

test('DPS assinada confere; sem assinatura é E0717; conteúdo, digest ou valor alterados são E0714', () => {
  const ok = assinado('DPS', 'infDPS', ID, '<a>1</a>');
  const r = conferir(ok, 'DPS', 'infDPS');
  assert.ok(!('Codigo' in r) && r.id === ID && r.texto.startsWith(`<DPS xmlns="${NFSE}" versao="1.02"><infDPS Id="${ID}"><a>1</a></infDPS><Signature`));
  assert.equal(codigo(conferir(`<DPS xmlns="${NFSE}"><infDPS Id="${ID}"><a>1</a></infDPS></DPS>`, 'DPS', 'infDPS')), 'E0717');
  const alterado = ok.replace('<a>1</a>', '<a>2</a>');
  assert.match(complemento(conferir(alterado, 'DPS', 'infDPS')) ?? '', /DigestValue/);
  const valor = /<SignatureValue>([^<]+)</.exec(ok)![1]!;
  const outroValor = ok.replace(valor, (valor[0] === 'A' ? 'B' : 'A') + valor.slice(1));
  assert.match(complemento(conferir(outroValor, 'DPS', 'infDPS')) ?? '', /SignatureValue/);
  // Elemento fora do infDPS (não assinado), texto solto, ou ordem trocada.
  assert.equal(codigo(conferir(ok.replace('<Signature', '<prest><xNome>Forjado</xNome></prest><Signature'), 'DPS', 'infDPS')), 'E0714');
  assert.equal(codigo(conferir(ok.replace('<Signature', 'texto<Signature'), 'DPS', 'infDPS')), 'E0714');
  const inf = ok.slice(ok.indexOf('<infDPS'), ok.indexOf('</infDPS>') + 9);
  assert.equal(codigo(conferir(ok.replace(inf, '').replace('</DPS>', `${inf}</DPS>`), 'DPS', 'infDPS')), 'E0714');
  // Referência para outro Id, Signature duplicada, ou fora do lugar.
  assert.equal(codigo(conferir(ok.replace(`URI="#${ID}"`, 'URI="#outro"'), 'DPS', 'infDPS')), 'E0714');
  const sig = ok.slice(ok.indexOf('<Signature'), ok.lastIndexOf('</DPS>'));
  assert.equal(codigo(conferir(ok.replace('</DPS>', `${sig}</DPS>`), 'DPS', 'infDPS')), 'E0714');
  assert.equal(codigo(conferir(ok.replace(sig, '').replace('<a>1</a>', `<a>1</a>${sig}`), 'DPS', 'infDPS')), 'E0717');
});

test('espaço XML antes do ">" do fechamento e muitos espaços entre atributos são aceitos', () => {
  assert.equal(canonicaDe(`<r${' '.repeat(5000)}a="1"\t\n b="2" ></r \n>`, 'r'), '<r a="1" b="2"></r>');
});

test('o XML pode vir fora da forma canônica: declaração, autofechadas, aspas simples, atributos fora de ordem, referências, CDATA e prefixos', () => {
  // Forma canônica do infDPS, escrita à mão.
  const canonico = `<infDPS xmlns="${NFSE}" Id="${ID}"><a b="1" c="x&amp;y"></a><t>&lt;1 &amp; 2&gt;</t></infDPS>`;
  const solto = `<infDPS   Id='${ID}' ><a c="x&#38;y"  b='1'/><t><![CDATA[<1 & 2>]]></t></infDPS>`;
  const xml = assinado('DPS', 'infDPS', ID, '', { canonico, xmlInf: solto });
  assert.ok(!('Codigo' in (conferir(`<?xml version="1.0" encoding="UTF-8"?>\r\n${xml}`, 'DPS', 'infDPS'))));
  assert.ok(!('Codigo' in (conferir(`<?xml version='1.0' encoding='utf-8' standalone='yes' ?>${xml}`, 'DPS', 'infDPS'))));
  // Com prefixo no lugar do namespace padrão: a SEFIN recusa prefixo (E1228).
  const prefixado = xml.replace(`<DPS xmlns="${NFSE}"`, `<nf:DPS xmlns:nf="${NFSE}"`).replace('</DPS>', '</nf:DPS>').replace(`<infDPS `, '<nf:infDPS ').replace('</infDPS>', '</nf:infDPS>');
  assert.equal(codigo(conferir(prefixado, 'DPS', 'infDPS')), 'E1228');
  // Inclusive na Signature.
  const ds = xml.replace(`<Signature xmlns="${DSIG}">`, `<ds:Signature xmlns:ds="${DSIG}">`).replace('</Signature>', '</ds:Signature>');
  assert.deepEqual(conferir(ds, 'DPS', 'infDPS'), { Codigo: 'E1228', Descricao: 'Uso de prefixo de namespace não permitido na área de dados descompactada.', Complemento: 'ds:Signature' });
});

test('C14N inclusiva leva os namespaces herdados; a exclusiva, só os usados', () => {
  // Raiz com um prefixo que o infDPS não usa: entra na inclusiva, não na exclusiva.
  const inclusiva = `<infDPS xmlns="${NFSE}" xmlns:z="urn:z" Id="${ID}"><a></a></infDPS>`;
  const exclusiva = `<infDPS xmlns="${NFSE}" Id="${ID}"><a></a></infDPS>`;
  const montar = (canonico: string, alg: string) =>
    assinado('DPS', 'infDPS', ID, '<a></a>', { canonico })
      .replace(`<DPS xmlns="${NFSE}"`, `<DPS xmlns="${NFSE}" xmlns:z="urn:z"`)
      .replace(/<Transform Algorithm="http:\/\/www\.w3\.org\/TR\/2001\/REC-xml-c14n-20010315"><\/Transform>/, `<Transform Algorithm="${alg}"></Transform>`);
  // A SignedInfo não muda (a assinatura é refeita pelo assinado só quando a digest muda), então refaz a assinatura aqui.
  const reassinar = (xml: string) => {
    const assinante = gerarAssinante(1);
    const si = xml.slice(xml.indexOf('<SignedInfo>'), xml.indexOf('</SignedInfo>') + 13);
    const valor = sign('sha256', Buffer.from(si.replace('<SignedInfo>', `<SignedInfo xmlns="${DSIG}" xmlns:z="urn:z">`)), assinante.chavePrivada).toString('base64');
    return xml.replace(/<SignatureValue>[^<]*</, `<SignatureValue>${valor}<`).replace(/<X509Certificate>[^<]*</, `<X509Certificate>${assinante.certificadoB64}<`);
  };
  const INC = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
  const EXC = 'http://www.w3.org/2001/10/xml-exc-c14n#';
  assert.ok(!('Codigo' in (conferir(reassinar(montar(inclusiva, INC)), 'DPS', 'infDPS'))));
  assert.ok(!('Codigo' in (conferir(reassinar(montar(exclusiva, EXC)), 'DPS', 'infDPS'))));
  assert.equal(codigo(conferir(reassinar(montar(exclusiva, INC)), 'DPS', 'infDPS')), 'E0714');
  assert.equal(codigo(conferir(reassinar(montar(inclusiva, EXC)), 'DPS', 'infDPS')), 'E0714');
});

test('nomes e prefixos Unicode (XML 1.0) são aceitos', () => {
  const xml = assinado('DPS', 'infDPS', ID, '<a></a>')
    .replace(`<DPS xmlns="${NFSE}"`, `<ñ:DPS xmlns:ñ="${NFSE}"`)
    .replace('</DPS>', '</ñ:DPS>')
    .replace(`<infDPS Id=`, '<ñ:infDPS Id=')
    .replace('</infDPS>', '</ñ:infDPS>');
  // O XML é lido (não é E1235); a recusa é a do prefixo, como na SEFIN.
  assert.equal(codigo(conferir(xml, 'DPS', 'infDPS')), 'E1228');
  assert.equal(canonicaDe(`<ñ:r xmlns:ñ="urn:x"><ñ:ação·x/></ñ:r>`, 'r'), '<ñ:r xmlns:ñ="urn:x"><ñ:ação·x></ñ:ação·x></ñ:r>');
  assert.equal(codigo(conferir(`<DPS xmlns="${NFSE}"><1a/></DPS>`, 'DPS', 'infDPS')), 'E1235');
});

test('pedido de evento: confere como a DPS', () => {
  const id = 'PRE' + '3'.repeat(50) + '101101';
  const r = conferir(assinado('pedRegEvento', 'infPedReg', id, '<e101101></e101101>'), 'pedRegEvento', 'infPedReg');
  assert.ok(!('Codigo' in r) && r.id === id && r.tipoEvento === '101101');
  for (const corpo of ['<e999999></e999999>', '', '<e101101></e101101><e105102></e105102>'])
    assert.equal(codigo(conferir(assinado('pedRegEvento', 'infPedReg', id, corpo), 'pedRegEvento', 'infPedReg')), 'E1235', corpo);
  assert.equal(codigo(conferir(`<pedRegEvento xmlns="${NFSE}"><infPedReg Id="${id}"></infPedReg></pedRegEvento>`, 'pedRegEvento', 'infPedReg')), 'E0717');
});

test('XML inválido é E1235, não exceção', () => {
  for (const xml of [
    '<DPS',
    `<!DOCTYPE x [<!ENTITY e "x">]><DPS xmlns="${NFSE}"/>`,
    `<DPS xmlns="${NFSE}"><a>&e;</a></DPS>`,
    `<DPS xmlns="${NFSE}"><a></b></DPS>`,
    `<DPS xmlns="${NFSE}" a="1" a="2"/>`,
    `<x:DPS/>`,
    `<DPS xmlns="urn:outro"/>`,
    `<DPS xmlns="${NFSE}"/><DPS xmlns="${NFSE}"/>`,
    '<a>'.repeat(200),
    `<DPS xmlns="${NFSE}"><a>&#x1;</a></DPS>`,
    `<DPS xmlns="${NFSE}"><a>&#xD800;</a></DPS>`,
    `<DPS xmlns="${NFSE}"><a>\u0001</a></DPS>`,
    `<DPS xmlns="${NFSE}"><a b="\uFFFE"/></DPS>`,
    `<DPS xmlns="${NFSE}"><a>\uD800</a></DPS>`,
    `<DPS xmlns="${NFSE}" xmlns:p="urn:p" xmlns:q="urn:p" p:a="1" q:a="2"/>`,
    `<DPS xmlns="${NFSE}"><a></ a></DPS>`,
    `<!-- antes --><DPS xmlns="${NFSE}"/>`,
    `<DPS xmlns="${NFSE}"><!-- <prest><CNPJ>1</CNPJ></prest> --></DPS>`,
    `<DPS xmlns="${NFSE}"><?x <CNPJ>1</CNPJ>?></DPS>`,
    `<DPS xmlns="${NFSE}"/><!-- depois -->`,
    `<?xml versão inválida?><DPS xmlns="${NFSE}"/>`,
    `<?xml encoding="UTF-8"?><DPS xmlns="${NFSE}"/>`,
    `<?xml version="1.0" standalone="talvez"?><DPS xmlns="${NFSE}"/>`,
    `<?xml version="1.0" encoding="ISO-8859-1"?><DPS xmlns="${NFSE}"/>`,
    `<?xml?><DPS xmlns="${NFSE}"/>`,
    `<DPS xmlns="${NFSE}" xmlns:xml="urn:outro"/>`,
    `<DPS xmlns="${NFSE}" xmlns:="urn:outro"/>`,
    `<DPS xmlns="${NFSE}" xmlns:xmlns="urn:outro"/>`,
    `<DPS xmlns="${NFSE}" xmlns:p="http://www.w3.org/XML/1998/namespace"/>`,
    `<DPS xmlns="http://www.w3.org/2000/xmlns/"/>`,
    `<DPS xmlns="${NFSE}"></DPS>\u00A0`,
    `<DPS xmlns="${NFSE}"><a\u00A0b="1"/></DPS>`,
    `<DPS xmlns="${NFSE}"><a ${Array.from({ length: 300 }, (_, i) => `a${i}="1"`).join(' ')}/></DPS>`,
    `<DPS xmlns="${NFSE}">${'<a/>'.repeat(200_001)}</DPS>`,
    `<DPS xmlns="${NFSE}"><a ${Array.from({ length: 70 }, (_, i) => `xmlns:p${i}="urn:${i}"`).join(' ')}/></DPS>`,
    `<DPS xmlns="${NFSE}">${`<a xmlns:p="urn:p"/>`.repeat(1001)}</DPS>`,
  ])
    assert.equal(codigo(conferir(xml, 'DPS', 'infDPS')), 'E1235', xml.slice(0, 60));
});

test('C14N do mock igual à do xmllint (documento inteiro, com comentários)', { skip: !temXmllint && 'sem xmllint' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'c14n-'));
  const casos = [
    `<r xmlns="urn:a" xmlns:b="urn:b"><b:x b:a="2" y="1" c="0" xmlns:c="urn:c" c:b="3"/><c xmlns=""><d xmlns="urn:a"/></c></r>`,
    `<r xmlns:p="urn:p"><p:a xmlns:p="urn:p" xmlns:q="urn:q"><q:b/></p:a><s xmlns:p="urn:outro"><p:c/></s></r>`,
    `<r a="&#9;&#10;&#13;x&quot;" b="  dois   espaços  "><t>a &amp; b &lt; c &gt; d&#13;</t><!-- nota --><?pi dado?></r>`,
    `<r xml:lang="pt"><a xml:space="preserve">  </a><![CDATA[<&>]]></r>`,
    `<r>\r\n linhas\r fim<e></e><e/></r>`,
    `<r xmlns="urn:a"><a xmlns="urn:a"><b xmlns=""/></a></r>`,
    // U+10000 vem antes de U+FF61 em UTF-16, e depois por ponto de código (a ordem da C14N).
    `<r xmlns:\u{10000}="urn:a" xmlns:\uFF61="urn:b" \u{10000}:x="1" \uFF61:y="2"/>`,
  ];
  casos.forEach((xml, i) => {
    const f = join(dir, `${i}.xml`);
    writeFileSync(f, xml);
    const raiz = /^<([\w:]+)/.exec(xml)![1]!.replace(/^\w+:/, '');
    for (const [flag, exclusiva] of [['--c14n', false], ['--exc-c14n', true]] as const) {
      const esperado = execFileSync('xmllint', [flag, f]).toString('utf8');
      assert.equal(canonicaDe(xml, raiz, { exclusiva, comentarios: true }), esperado, `caso ${i} ${flag}`);
    }
  });
});

test('digest é do infDPS canônico (conferência cruzada com SHA-256 direto)', () => {
  const canonico = `<infDPS xmlns="${NFSE}" Id="${ID}"><a></a></infDPS>`;
  const xml = assinado('DPS', 'infDPS', ID, '<a></a>');
  assert.equal(/<DigestValue>([^<]+)</.exec(xml)![1], createHash('sha256').update(canonico).digest('base64'));
  assert.equal(canonicaDe(xml, 'infDPS'), canonico);
});
