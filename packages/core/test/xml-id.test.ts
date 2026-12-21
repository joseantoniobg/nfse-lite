import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveDoId, marcacaoSimples, ocorrencias } from '../src/xml/id.ts';

const CH = '355030822123456780001950000000000001261200000SIMU0';

test('chaveDoId lê o Id do primeiro filho da raiz', () => {
  const ns = 'xmlns="http://www.sped.fazenda.gov.br/nfse"';
  assert.equal(chaveDoId(`<?xml version="1.0" encoding="utf-8"?><NFSe versao="1.02" ${ns}><infNFSe Id="NFS${CH}"><x/></infNFSe></NFSe>`, 'NFSe', 'infNFSe', 'NFS'), CH);
  assert.equal(chaveDoId(`\uFEFF\n<NFSe ${ns}>\n  <infNFSe versao='1' Id="NFS${CH}">`, 'NFSe', 'infNFSe', 'NFS'), CH);
  assert.equal(chaveDoId(`<evento ${ns}><infEvento Id="EVT${CH}101101001">`, 'evento', 'infEvento', 'EVT', 9), CH);
  // Sufixo com o tamanho errado, prefixo errado, Id fora do lugar.
  assert.equal(chaveDoId(`<evento><infEvento Id="EVT${CH}1011">`, 'evento', 'infEvento', 'EVT', 9), undefined);
  assert.equal(chaveDoId(`<NFSe><infNFSe Id="DPS${CH}">`, 'NFSe', 'infNFSe', 'NFS'), undefined);
  assert.equal(chaveDoId(`<!--<NFSe><infNFSe Id="NFS${CH}">--><NFSe><infNFSe Id="NFS0">`, 'NFSe', 'infNFSe', 'NFS'), undefined);
  assert.equal(chaveDoId(`<NFSe><infNFSe data-Id="NFS${CH}" Id="NFS0">`, 'NFSe', 'infNFSe', 'NFS'), undefined);
  assert.equal(chaveDoId(`<NFSe><infNFSe x="a Id=&quot;NFS${CH}&quot;" y='Id="NFS${CH}"'>`, 'NFSe', 'infNFSe', 'NFS'), undefined);
  assert.equal(chaveDoId(`<NFSe><outro/><infNFSe Id="NFS${CH}">`, 'NFSe', 'infNFSe', 'NFS'), undefined);
  assert.equal(chaveDoId(`<Raiz><NFSe><infNFSe Id="NFS${CH}">`, 'NFSe', 'infNFSe', 'NFS'), undefined);
});

test('chaveDoId lê só o começo: custo constante em XML grande ou hostil', () => {
  const hostil = '<NFSe' + ' a="b"'.repeat(200_000) + ' ' + ' '.repeat(1_000_000);
  const t0 = performance.now();
  assert.equal(chaveDoId(hostil, 'NFSe', 'infNFSe', 'NFS'), undefined);
  assert.ok(performance.now() - t0 < 200);
});

test('marcacaoSimples recusa comentário, CDATA, DOCTYPE e PI fora da declaração', () => {
  assert.equal(marcacaoSimples('<?xml version="1.0"?><a b="1">x &lt; y</a>'), true);
  assert.equal(marcacaoSimples('<a/>'), true);
  assert.equal(marcacaoSimples('\uFEFF <?xml version="1.0"?><a/>'), true);
  for (const x of ['<a><!--c--></a>', '<a><![CDATA[<b/>]]></a>', '<!DOCTYPE a><a/>', '<?xml version="1.0"?><a><?pi x?></a>', '<a/><?xml version="1.0"?>', '<?pi?><a/>'])
    assert.equal(marcacaoSimples(x), false, x);
});

test('ocorrencias conta só a tag exata', () => {
  assert.equal(ocorrencias('<infDPS Id="1"><x/></infDPS><infDPSx/><infDPS>', 'infDPS'), 2);
  assert.equal(ocorrencias('<a/>', 'infDPS'), 0);
});
