# Regras da reforma tributária: quando o grupo IBS/CBS é obrigatório

> 22/12/2026. O módulo `nfse-lite/regras` responde se a DPS precisa do grupo `IBSCBS`, desde quando, por qual hipótese e com base em qual norma.

O grupo `IBSCBS` é opcional no XSD, nas versões 1.01 e 1.02. O que o torna obrigatório é o calendário da reforma, que já mudou uma vez e pode mudar de novo. Por isso as datas ficam em dados versionados (`packages/core/src/regras/ibscbs.ts`), e cada versão cita a norma, a data de publicação e o link do PDF oficial. Calendário novo vira uma versão nova da regra e uma versão *minor* do pacote, sem mudança de API.

O SDK não calcula tributos nem dá parecer fiscal: diz o que a norma publicada exige.

## Uso

```ts
import { exigeIBSCBS, exigeIBSCBSNaDps } from 'nfse-lite/regras';

const r = exigeIBSCBS({ competencia: '2027-01-15', cTribNac: '99.03.01', opSimpNac: '1' });
r.exigido;         // true: a norma exige o grupo
r.recusaSemGrupo;  // true: a SEFIN recusa a DPS sem ele (E0855)
r.desde;           // '2027-01-01'
r.hipotese;        // { id: 'locacao', dispositivo: 'art. 1º, III, g', descricao: '...' }
r.regra;           // { versao: 2, norma: 'Ato Conjunto RFB/CGIBS nº 7/2026 (altera o nº 4/2026)', publicacao: '2026-11-13', link: '...' }
r.motivo;          // frase pronta para log ou tela

// Direto da infDPS (competência, cTribNac e opSimpNac):
exigeIBSCBSNaDps(infDPS, { plataformaDigital: false });

// O que valia antes do Ato 7 (auditoria de notas antigas):
exigeIBSCBS({ competencia: '2026-12-01', cTribNac: '010501', opSimpNac: '1', legislacaoEm: '2026-11-12' });
```

- **`plataformaDigital`:** a única hipótese que o `cTribNac` não revela é a do fornecimento por plataforma digital (LC 214/2025, art. 22). Quem emite por uma plataforma informa.
- **`exigido` e `recusaSemGrupo`:** podem divergir. Por exemplo, a norma só exige o grupo do licenciamento de software (subitem 1.05) a partir de 01/03/2027, mas o Anexo I recusa a DPS do regime normal sem o grupo desde 01/10/2026 (veja abaixo). Mande o grupo quando qualquer um dos dois for `true`.
- **Entradas inválidas:** competência que não é data AAAA-MM-DD, `cTribNac` fora dos itens 01 a 40 e 99 e `opSimpNac` diferente de 1, 2 e 3 lançam `RangeError`.

## As datas (versão 2, Ato Conjunto nº 7/2026)

| Alínea do art. 1º, III | `cTribNac` | Regime normal | Simples Nacional (§ 1º) |
|---|---|---|---|
| a) serviços por plataforma digital (LC 214, art. 22) | qualquer, com `plataformaDigital: true` | 01/03/2027 | 01/03/2027 |
| b) subitens 1.03, 1.05 e 1.09 da LC 116 | 01.03, 01.05, 01.09 | 01/03/2027 | 01/03/2027 |
| c) subitem 16.01 da LC 116 | 16.01 | 01/03/2027 | 01/03/2027 |
| d) demais serviços da LC 116 | itens 01 a 40 | **01/10/2026** | 01/01/2027 |
| e) bens imateriais fora da LC 116 | 99.02 | 01/01/2027 | 01/01/2027 |
| f) condomínio edilício | 99.05 | 01/01/2027 | 01/01/2027 |
| g) locação de bens móveis; locação, cessão onerosa e arrendamento de imóveis | 99.03, 99.04 | 01/01/2027 | 01/01/2027 |
| h) demais fornecimentos | 99.01 e outros 99 | 01/01/2027 | 01/01/2027 |

Na versão 1 (Ato Conjunto nº 4/2026, publicado em 31/07/2026), as alíneas a, b, c, e, f, g e h começavam em 01/12/2026, a alínea d em 01/10/2026 e o Simples em 01/01/2027 em tudo.

O texto fala em "optantes pelo Simples Nacional", sem citar o MEI. O SDK trata o MEI (`opSimpNac = 2`) como optante, porque o SIMEI faz parte do Simples. O nanoempreendedor, dispensado de emitir até 31/12/2028 pelo Ato Conjunto nº 6/2026, não aparece na DPS: quem é dispensado não emite.

### Fontes

- [Ato Conjunto RFB/CGIBS nº 4, de 30/07/2026](https://www.cgibs.gov.br/upload/arquivos/202607/31091735-20260730-16h30-ato-conjunto-rfb-cgibs-na-c2-ba-4-260731-090909.pdf), art. 1º, III e § 1º.
- [Ato Conjunto RFB/CGIBS nº 7, de 11/11/2026](https://www.cgibs.gov.br/upload/arquivos/202611/13061456-ato-conjunto-7-rfb-cgibs-alteracao-ato-4.pdf), que deu nova redação às alíneas a, b, c e e a h e ao § 1º.
- [Nota Técnica SE/CGNFS-e nº 007, de 07/02/2026](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/nt-007-se-cgnfse-v1-0.pdf), item 3.a: os códigos 99.01.01 a 99.04.01. O 99.05 (condomínios) vem do Anexo I do leiaute 1.02.

Os textos foram lidos nos PDFs assinados que o CGIBS publica. A data no DOU não foi conferida no in.gov.br, que não abriu.

## O que a SEFIN faz de fato

O Anexo I do leiaute 1.02 (10/12/2026) tem a rejeição **E0855**: "É obrigatório declarar informações de IBS/CBS quando a data de competência for igual ou posterior a 01/10/2026". O texto não abre exceção para regime ou serviço.

- **Simples:** na produção restrita, em 22/12/2026, uma DPS 1.02 de uma ME/EPP (`opSimpNac = 3`), serviço 01.01.01 e competência 22/12/2026, **sem** o grupo `IBSCBS`, foi autorizada e depois cancelada (`scripts/spike-emitir.ts --sem-ibscbs`). A SEFIN não aplica a E0855 ao Simples antes da data do Ato.
- **Regime normal:** não deu para testar, porque a SEFIN confere o `opSimpNac` no cadastro do Simples (E0160) e o certificado de teste é de uma empresa do Simples. Vale o texto do Anexo: `recusaSemGrupo` é `true` para o regime normal desde 01/10/2026, em qualquer serviço.

O teste `regras.test.ts` confere que o Anexo I versionado ainda traz a E0855 com 01/10/2026 e os códigos 99.xx usados nas hipóteses. Uma planilha nova que mude isso quebra o teste.

## O adiamento no STF

Em 21/12/2026, o ministro Dias Toffoli homologou, *ad referendum* do Plenário, o acordo que adia para 01/03/2027 o início da **cobrança** da CBS, do IBS e do Imposto Seletivo (ADI 8.053). No referendo virtual, o ministro Flávio Dino pediu destaque, e o caso vai ao Plenário físico. Pelo que se publicou, a liminar continua valendo. O acordo trata da cobrança, não da emissão de documentos: as datas dos Atos 4 e 7 seguem valendo até sair um ato conjunto novo. Estes pontos vêm de fontes secundárias (Migalhas, Lefosse, Contábeis); a decisão não abriu no portal do STF.

## Leiaute 1.01 ou 1.02

O plano previa escolher o leiaute (endpoint `/SefinNacional` para a 1.01, `/v2` para a 1.02) pela data. O teste acima mostra que a 1.02 aceita a DPS sem o grupo quando ele não é exigido, então essa escolha não é necessária por enquanto. O padrão continua sendo a 1.02.
