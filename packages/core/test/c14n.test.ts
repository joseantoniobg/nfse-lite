import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { canonicalizar, elementos, lerXml } from '../src/xml/c14n.ts';

/** A forma canônica do documento inteiro segundo o xmllint (libxml2), a referência. */
const xmllint = (xml: string, exclusiva: boolean) => execFileSync('xmllint', [exclusiva ? '--exc-c14n' : '--c14n', '-'], { input: xml }).toString('utf8');

const DOCUMENTOS: [string, string][] = [
  ['tags autofechadas e atributos fora de ordem', `<NFSe versao="1.02" xmlns="http://www.sped.fazenda.gov.br/nfse"><inf b="2" Id='x' a="1"><v/><w   z="1"  /></inf></NFSe>`],
  ['entidades, referências numéricas e escapes', `<a t="&lt;&amp;&gt;&quot;&apos;&#9;&#10;&#13;"><b>&lt;&gt;&amp;&#xD;&#x41;&#233;'"</b><c>Município &amp; Serviço</c></a>`],
  ['fim de linha e espaço em atributo', '<a x="um\r\ndois\tTAB">linha\r\noutra\rfim</a>'],
  ['namespaces com prefixo e redundantes', `<r xmlns="urn:a" xmlns:p="urn:p" xmlns:q="urn:q"><p:e q:z="1" a="2" p:y="3"><f xmlns="urn:a" xmlns:p="urn:p"/></p:e></r>`],
  ['desfazendo o namespace padrão', `<r xmlns="urn:a"><s xmlns=""><t/></s><u xmlns="urn:b"><v xmlns="urn:b"/></u></r>`],
  ['Signature dentro de outro namespace, como na NFS-e', `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS1"><DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infDPS Id="DPS1"/><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><CanonicalizationMethod Algorithm="u" /></SignedInfo></Signature></DPS></infNFSe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></NFSe>`],
  ['declaração XML, BOM e espaço fora da raiz', '\uFEFF<?xml version="1.0" encoding="utf-8"?>\n<a>\n  <b>texto</b>\n</a>\n'],
  ['xml:lang e não ASCII', `<a xml:lang="pt-BR" Id="ção"><b xml:space="preserve">  São Paulo — Jaraguá  </b></a>`],
];

for (const [nome, xml] of DOCUMENTOS) {
  test(`C14N igual à do xmllint: ${nome}`, () => {
    const raiz = lerXml(xml);
    assert.equal(canonicalizar(raiz, false), xmllint(xml, false), 'inclusiva');
    assert.equal(canonicalizar(raiz, true), xmllint(xml, true), 'exclusiva');
  });
}

test('C14N de um elemento do meio: namespaces herdados (inclusiva) ou só os usados (exclusiva)', () => {
  const doc = lerXml(`<r xmlns="urn:a" xmlns:p="urn:p" xml:lang="pt"><e Id="1"><f p:x="1"/></e></r>`);
  const e = elementos(doc)[0]!;
  assert.equal(canonicalizar(e, false), '<e xmlns="urn:a" xmlns:p="urn:p" Id="1" xml:lang="pt"><f p:x="1"></f></e>');
  assert.equal(canonicalizar(e, true), '<e xmlns="urn:a" Id="1"><f xmlns:p="urn:p" p:x="1"></f></e>');
});

test('recusa o que não é do subconjunto aceito, em vez de interpretar pela metade', () => {
  const recusados: [string, string][] = [
    ['comentário', '<a><!-- x --></a>'],
    ['CDATA', '<a><![CDATA[x]]></a>'],
    ['DOCTYPE', '<!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>'],
    ['instrução de processamento', '<a><?pi x?></a>'],
    ['entidade não predefinida', '<a>&nbsp;</a>'],
    ['& solto', '<a>a & b</a>'],
    ['referência a caractere inválido', '<a>&#0;</a>'],
    ['fechamento trocado', '<a><b></a></b>'],
    ['atributo repetido', '<a x="1" x="2"/>'],
    ['atributo sem aspas', '<a x=1/>'],
    ['< em atributo', '<a x="<"/>'],
    ['duas raízes', '<a/><b/>'],
    ['texto fora da raiz', '<a/>x'],
    ['incompleto', '<a><b>'],
    ['aninhado demais', '<a>'.repeat(100) + '</a>'.repeat(100)],
  ];
  for (const [nome, xml] of recusados) assert.throws(() => lerXml(xml), Error, nome);
  // Tetos contra XML feito para esgotar memória.
  assert.throws(() => lerXml(`<a>${'<b/>'.repeat(20_001)}</a>`), /mais de 20000 elementos/);
  assert.ok(lerXml(`<a>${'<b/>'.repeat(19_999)}</a>`));
  assert.throws(() => lerXml(`<a ${Array.from({ length: 65 }, (_, i) => `a${i}="1"`).join(' ')}/>`), /atributos demais/);
  assert.throws(() => lerXml(`<a>${'x'.repeat(2 * 1024 * 1024)}</a>`), /acima de 2 MB/);
  // Prefixo sem declaração só aparece ao canonicalizar.
  assert.throws(() => canonicalizar(lerXml('<p:a/>')), /prefixo p/);
});
