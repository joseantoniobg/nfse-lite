# nfse-lite — Plano do projeto (v0)

> Escrito e aprovado em 21/12/2026. datas, metas e números marcados como **hipótese** só viram compromisso depois do spike da semana 0.

## 1. Tese

SDK em TypeScript para a **NFS-e Nacional** (SEFIN Nacional + ADN), com dois diferenciais:

1. **Performance e pegada mínima**: zero dependências em runtime, só APIs nativas do Node, e um benchmark público e reproduzível contra os outros SDKs.
2. **Pronto para a reforma tributária**: leiaute v1.02 (NT 009, grupo `IBSCBS`) e regras versionadas por vigência, para atravessar o cronograma de 2027 sem quebrar quem usa.

A frase do lançamento seria algo como: *"Emita NFS-e Nacional com um pacote de X KB, sem dependências, N× menos memória que a alternativa mais usada."*

## 2. Panorama (medido em 21/12/2026)

`node_modules` de cada pacote instalado sozinho (`npm i --ignore-scripts`, Node 24):

| Pacote | Versão | Instalado | Dependências que pesam | IBS/CBS (NT 009) |
|---|---|---|---|---|
| `nfse-nacional` | 0.3.0 | 75 MB | node-forge, xml-crypto, zod, qrcode, csv-parse | a verificar |
| `nfse-brazil-national` | 1.1.0 | 43 MB | node-forge, xml-crypto, axios, pdfmake, handlebars | a verificar |
| `open-nfse` | 0.12.2 | 39 MB | node-forge, xml-crypto, xmllint-wasm, undici, pdfkit (8 MB), fontkit | **sim** |
| `nfse-js` | 0.3.0 | 17 MB | node-forge, xml-crypto, xmllint-wasm, xmldom | a verificar |
| `@sinete/nfse` | 0.4.1 | 11 MB | 5 pacotes próprios | a verificar |
| `@useinvio/nfse-sdk` | 3.3.1 | 5,8 MB | node-forge, xml-crypto, libxml2-wasm, xmldom | a verificar |
| `nfse-nacional-core` | 0.4.0 | 4,1 MB | node-forge, fast-xml-parser (só ADN) | — |

Downloads no último mês, pelo npm: `open-nfse` ~18,5 mil, `@useinvio/nfse-sdk` ~3 mil, os demais abaixo de 2 mil. No GitHub, nenhum passa de 4 estrelas. Fora do Node, a referência madura é o [OpenAC.Net.NFSe.Nacional](https://github.com/OpenAC-Net/OpenAC.Net.NFSe.Nacional) (.NET).

**O que isso significa para nós:**

- O `open-nfse` já implementa a NT 009. Ter IBS/CBS não basta para nos diferenciar; o diferencial é **pegada + benchmark + regras versionadas + qualidade**.
- Todos repetem o mesmo trio: node-forge (ler o .pfx), xml-crypto + xmldom (assinar), libxml em WASM (validar XSD). É exatamente o que vamos substituir.
- A especificação é pública. A implementação será nossa, sem copiar código de nenhum deles.

## 3. Metas mensuráveis (hipóteses, revisadas no spike)

| Métrica | Meta | Como medimos |
|---|---|---|
| Dependências em runtime | **0** | `package.json` |
| Pacote principal instalado | ≤ 300 KB (medido em 21/12: 347 KB, dos quais 223 KB são tipos gerados com documentação; o runtime tem 108 KB) | soma dos bytes do `node_modules` |
| Bundle do caminho "emitir" (min + gzip) | ≤ 50 KB | esbuild + metafile |
| Cold start (`import` + carregar o certificado) | ≥ 3× mais rápido que a mediana dos concorrentes (medido em 22/12, com a 1ª DPS: 5,8×) | `packages/bench`, processo novo por rodada |
| Memória para 1.000 emissões contra o mock | ≥ 3× menos RSS **acima do piso do Node** que a mediana (medido em 22/12, já conferindo a assinatura da SEFIN: 7,5 MB contra 133 MB, ou 18×; no absoluto, 113 MB contra 238 MB, ou 2,1×) | `maxRSS` do processo menos o da referência `node:https` puro, mesmas requisições |
| Vazão (montar + assinar + compactar a DPS) | ≥ 2× a mediana (medido em 22/12: 5,2×) | `packages/bench`, laço próprio com `performance.now()` |

Se o spike mostrar que alguma meta é irreal, ajustamos o número e publicamos o resultado verdadeiro, com o mesmo método para todos.

A meta de memória era RSS absoluto ≥ 3× menor. Em 21/12, a medição mostrou um piso de ~100 MB que é do próprio Node: só fazer as mesmas 1.000 requisições HTTPS com mTLS, sem SDK, já chega a isso. Com a mediana dos concorrentes em ~250 MB, o máximo possível seria ~2,5×. Com o OK do usuário, a meta passou a ser medida acima do piso, e o absoluto continua publicado ao lado.

## 4. Escopo

### MVP (1.0)

- **Certificado A1**: ler .pfx/.p12 (e PEM), extrair chave e cadeia, avisar sobre vencimento.
- **DPS**: tipos TS do leiaute **v1.01** (NT 004 + NT 007) e **v1.02** (NT 009), montagem, validação e assinatura.
- **SEFIN Nacional**: emitir (`POST /nfse`), consultar por chave (`GET /nfse/{chave}`), consultar por DPS (`GET /dps/{id}`), eventos (`POST /nfse/{chave}/eventos`): cancelamento e substituição.
- **ADN**: distribuição por NSU (`/DFe/{nsu}`), parametrização municipal (alíquotas, convênio).
- **Erros**: códigos da SEFIN mapeados para tipos TS com mensagem clara. Recuperação idempotente: se a emissão der timeout, consultar pelo id da DPS antes de reenviar.
- **Ambientes**: produção e produção restrita (homologação).
- **IBS/CBS**: grupo `IBSCBS` completo e regras de obrigatoriedade por vigência e por tipo de serviço (seção 7).

### Pacotes satélites (mesmo monorepo, opcionais)

- `@nfse-lite/mock`: simulador da SEFIN/ADN (seção 8). Necessário para testes e para o benchmark.
- `@nfse-lite/bench`: o benchmark público.
- `@nfse-lite/danfse`: geração do PDF (depois da 1.0, fora do pacote principal).

### Fora do escopo

- Calcular tributos "do zero". O SDK preenche, valida e confere a consistência do grupo IBS/CBS conforme a NT, com base nos dados e alíquotas informados ou obtidos na parametrização do ADN. Não é consultoria fiscal, e o README dirá isso.
- Padrões municipais antigos (ABRASF, GINFES etc.). Só o Nacional.
- Navegadores e Deno/Bun na 1.0: o alvo é Node ≥ 22.

## 5. Arquitetura

```
packages/
  core/            # nfse-lite (o pacote publicado)
    cert/          # PKCS#12 próprio sobre node:crypto (+ RC2 em TS, carregado sob demanda)
    xml/           # writer canônico + reader mínimo (só o que a SEFIN devolve)
    sign/          # XMLDSig enveloped, RSA-SHA256, C14N
    schema/        # validadores GERADOS a partir dos XSDs oficiais (build time)
    dps/           # tipos v1.01 e v1.02 e o montador de DPS 1.02 (nfse-lite/montar, 22/12/2026)
    regras/        # regras versionadas por vigência (IBS/CBS, obrigatoriedades)
    transport/     # node:https com mTLS, gzip+base64, retry, timeouts
    sefin/  adn/   # clientes por API
    errors/        # catálogo de rejeições
  mock/  bench/  danfse/
tools/
  xsd-codegen/     # XSD -> tipos TS + validadores
```

Princípios:

- **Zero dependências em runtime**; dependências só de desenvolvimento.
- **ESM, `sideEffects: false`, subpath exports** (`nfse-lite/adn`, `nfse-lite/rules`) para quem só usa parte do SDK não carregar o resto.
- **Nada de DOM em memória para gerar XML**: o writer emite a string já canônica, em ordem de schema. Assim a canonicalização (C14N) da nossa própria saída é a identidade, e assinar vira `hash + crypto.sign`.
- **Validação gerada, não interpretada**: o codegen transforma os XSDs em funções TS pequenas (tamanho, padrão, enum, obrigatoriedade, ordem). Em troca dos ~MB de libxml-WASM, uma suíte de conformidade compara nosso validador com o `xmllint` real em CI, em centenas de XMLs.
- **API funcional e tipada**: `createClient({ ambiente, certificado })` e depois `client.emitir(dps)`, com tipos discriminados para sucesso e rejeição.

### O que já sabemos da especificação

Levantado lendo o código de um concorrente instalado e as páginas da documentação oficial. **Tudo precisa ser conferido nos Anexos I e II antes do código.**

- Hosts: `sefin.nfse.gov.br/SefinNacional`, `sefin.producaorestrita.nfse.gov.br/SefinNacional`, `adn.nfse.gov.br/contribuintes`, `adn.producaorestrita.nfse.gov.br/contribuintes`.
- Corpo das requisições: JSON com o XML compactado em gzip e codificado em base64 (`dpsXmlGZipB64`, `pedidoRegistroEventoXmlGZipB64`). A resposta traz `nfseXmlGZipB64`.
- Assinatura: XMLDSig enveloped, C14N, `Reference URI="#<infDPS.Id>"` (nos eventos, `#<infPedReg.Id>`). **Confirmado na produção restrita em 21/12/2026: RSA-SHA1 e RSA-SHA256 são aceitas.**
- Autenticação: mTLS com o mesmo certificado ICP-Brasil A1. **Confirmado: funciona sem enviar a cadeia intermediária.**
- A produção roda **dois endpoints em paralelo**: leiaute v1.01 (NT 004 + NT 007) e v1.02 (NT 009). A produção restrita publica Anexo I v1.02 (10/12/2026), Anexo II v1.02 (08/12/2026), XSDs de 08/12/2026, NT 009 v1.02 e o Anexo VII (IndOp IBS/CBS v1.03.00). A própria página avisa que a documentação definitiva ainda depende do CGNFS.

## 6. O maior risco técnico: ler o .pfx sem node-forge

O Node não tem API para extrair a chave de um PKCS#12, e é por isso que todos usam o node-forge (1,8 MB). Teste feito em 21/12/2026, Node 24.21 / OpenSSL 3.5.8:

| Cifra (aparece em .pfx) | Nativo |
|---|---|
| AES-256-CBC (PBES2, .pfx modernos) | OK |
| 3DES (`des-ede3-cbc`, .pfx antigos) | OK |
| RC2-40 / RC2-CBC (.pfx bem antigos, comum em exportações do Windows) | **não suportado** (`ERR_OSSL_EVP_UNSUPPORTED`) |

Plano:

1. Parser ASN.1/DER mínimo + PBKDF2 (nativo) + o KDF de PKCS#12 (RFC 7292, apêndice B) em TS, sobre os hashes nativos.
2. RC2 (RFC 2268) implementado em TS, ~150 linhas, em módulo **carregado sob demanda**: só quem tem certificado antigo paga por ele.
3. Suíte com .pfx gerados por OpenSSL (todas as combinações de cifra) e, se possível, certificados reais de certificadoras diferentes, sempre fora do repositório.
4. Plano B, caso algo dê errado: aceitar PEM e oferecer `npx nfse-lite convert-pfx`.

## 7. Reforma tributária: o que o SDK precisa saber

### Calendário (conferido nos textos oficiais em 22/12/2026)

Obrigatoriedade do grupo IBS/CBS na NFS-e, pelo Ato Conjunto RFB/CGIBS nº 4/2026 (art. 1º, III e § 1º) com a redação do nº 7/2026:

| Data | Regime normal | Simples Nacional |
|---|---|---|
| 01/10/2026 | Serviços da LC 116 fora das alíneas a, b e c (alínea d) | — |
| 01/01/2027 | Bens imateriais (99.02), condomínio (99.05), locações (99.03 e 99.04) e demais fornecimentos (alíneas e a h) | Alíneas d a h |
| 01/03/2027 | Plataformas digitais (LC 214, art. 22) e subitens 1.03, 1.05, 1.09 e 16.01 da LC 116 (alíneas a, b e c) | Alíneas a, b e c |

A tabela completa, as fontes e o comportamento real da SEFIN (E0855) estão em [`docs/regras.md`](regras.md). O Ato nº 4 original tinha 01/12/2026 nas alíneas a a c e e a h, e 01/01/2027 para o Simples em tudo.

Em 21/12/2026 o STF (ministro Toffoli, *ad referendum*, ADI 8.053) adiou para **01/03/2027 o início da cobrança** de CBS e IBS; o Plenário ainda vai julgar, depois do destaque do ministro Dino. O acordo não muda as datas de emissão.

### Como o SDK trata isso

- ~~Regras como dados versionados~~ **entregue em 22/12/2026** em `nfse-lite/regras`: `ibscbs.obrigatoriedade` v1 (Ato 4) e v2 (Ato 7), cada uma com norma, publicação e link. A v3 prevista para o adiamento no STF não foi necessária, porque o adiamento é da cobrança.
- `exigeIBSCBS({ competencia, cTribNac, opSimpNac, plataformaDigital })` responde **qual hipótese decidiu e por quê**, e se a SEFIN recusa a DPS sem o grupo (E0855).
- **O leiaute vem da data:** não foi feito. Na produção restrita, a 1.02 aceita a DPS sem o grupo quando ele não é exigido (testado com o Simples), então não há por que trocar de endpoint pela data. Fica a 1.02 como padrão, com opção de forçar a 1.01.
- Mudou o calendário? Sai uma versão *minor* só com dados novos, sem mudança de API.

## 8. Simulador da SEFIN/ADN (`@nfse-lite/mock`)

Serve para três coisas: testes sem certificado real, CI determinístico e benchmark justo, sem a variação de rede da produção restrita.

- Servidor HTTPS com mTLS (CA e certificados de teste gerados na hora), os mesmos caminhos e formatos da SEFIN.
- Valida o XML com o `xmllint` real dentro do mock (lá o peso não importa), confere a assinatura e devolve as rejeições reais do catálogo.
- Cenários programáveis: sucesso, rejeição por código, timeout, 5xx intermitente, DPS duplicada (para testar a recuperação idempotente).
- Distribuído como imagem Docker e como pacote npm. Serve para qualquer linguagem, o que dá alcance além da bolha TS.
- Entregue em 21/12/2026 (`packages/mock`). O cliente é qualquer certificado, e as rotas de controle ficam em `/__mock/` (ver o [README](../packages/mock/README.md)). Ficaram para depois:
  - a validação por `xmllint`: o leiaute já é validado no cliente, e o `xmllint` como dependência do mock afastaria quem usa só o Node;
  - a conferência da assinatura (entregue em 22/12/2026, com C14N própria do mock, independente da do SDK: E0717 e E0714; a cadeia e o titular, E0715 a E0718, ficam de fora porque o certificado de teste não é ICP-Brasil).
- Anotado na revisão de segurança do Codex (21/12/2026, com o OK do usuário): o mock não vincula leitura e rotas de controle ao contribuinte do certificado. É uma ferramenta local de teste, sem dados reais, com aviso no README e na CLI, `--ca-clientes` e Docker publicado só em 127.0.0.1.

## 9. Benchmark público (`@nfse-lite/bench`)

- **Mesmos cenários para todos**: carregar o certificado; montar, assinar e compactar 1 DPS; 1.000 emissões contra o mock; consultar e cancelar.
- **Isolamento**: cada SDK num processo e num container próprios, versões fixadas, Node fixado, 10 rodadas, mediana e p95.
- **Métricas**: tamanho instalado, bundle, cold start, RSS e heap de pico, vazão.
- **Justiça**: o escopo de cada SDK fica explícito na tabela (quem traz PDF, quem valida XSD). Medimos também "concorrente sem o PDF" quando der. Os concorrentes podem abrir PR corrigindo o próprio adaptador.
- O resultado sai do CI (GitHub Actions), vira gráfico no README e fica num histórico por versão.
- Entregue em 21/12/2026 (`packages/bench`, workflow `Benchmark`), com seis SDKs e isolamento por processo (sem container por enquanto). O `@useinvio/nfse-sdk` ficou fora das emissões, porque tem a URL fixa no código. O gráfico entrou no README e no site em 22/12/2026 (`pnpm grafico`, gerado do último resultado).

## 10. Cronograma (hipótese: ~2 h por dia útil, em paralelo ao Codinova Global)

| Semana | Período | Entrega | Post no LinkedIn |
|---|---|---|---|
| S0 | 22/12 – 04/01 | **Spike**: PKCS#12 nativo + assinatura de 1 DPS aceita na produção restrita; baseline de pegada e memória dos concorrentes | "Por que todo SDK de NFS-e pesa 40 MB?" |
| S1–S2 | 05/01 – 18/01 | Monorepo, CI, writer XML, tipos DPS v1.01/v1.02, transporte mTLS, emitir e consultar | "Assinando XML com certificado A1 sem node-forge" |
| S3 | 19/01 – 25/01 | Eventos (cancelar, substituir), recuperação idempotente, ADN (NSU, parametrização) | — |
| S4 | 26/01 – 01/02 | Codegen XSD → validadores + suíte de conformidade contra o `xmllint` | "Trocando 5 MB de WASM por validadores gerados" |
| S5 | 02/02 – 08/02 | Mock SEFIN (Docker + npm) e o benchmark rodando no CI | Primeiro gráfico do benchmark |
| S6 | 09/02 – 15/02 | Regras IBS/CBS versionadas, E2E na produção restrita com o leiaute v1.02 | "O que muda na NFS-e em 1º de março" |
| S7 | 16/02 – 22/02 | Site de docs e `1.0.0-rc` (adiantados em 22/12/2026: `site/`, pacotes prontos, checklist em `docs/lancamento.md`; publicados em 22/12/2026: repositório público, site no ar, `nfse-lite@1.0.0-rc.0` e `@nfse-lite/mock@1.0.0-rc.0` no npm na tag `next`), guias de migração dos concorrentes (entregue em 22/12/2026: `/guias/migrar/`) | — |
| S8 | 23/02 – 01/03 | **1.0.0** (adiantada para 22/12/2026, a pedido do mantenedor, depois do E2E completo na produção restrita; publicada pelo CI com trusted publishing e aprovação em estágio), folga para ajustes de última hora no cronograma oficial (vira versão minor de dados) | Lançamento com o benchmark |

O ponto de decisão é o fim da S0. Se o spike falhar em ler o .pfx ou em ter a DPS aceita, revemos as metas antes de seguir.

## 11. Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| Certificados com cifras raras | Usuário não consegue carregar o A1 | RC2 em TS, suíte de cifras, plano B com PEM |
| Validador gerado diverge do XSD | Nota rejeitada na SEFIN | Conformidade contra o `xmllint` no CI, fuzzing com XMLs gerados |
| Cronograma oficial muda de novo | Regra errada no SDK | Regras como dados, versão *minor* só de dados, monitorar o DOU e o portal |
| Documentação oficial ainda em "minuta" | Retrabalho | Suporte a v1.01 e v1.02 por configuração; acompanhar as NTs |
| Produção restrita instável | E2E intermitente | Mock para o CI; E2E real agendado, sem bloquear merge |
| Benchmark visto como injusto | Desgaste público | Metodologia aberta, adaptadores revisáveis pelos autores, escopo explícito |
| Tempo dividido com o Codinova | Atraso | S0 decide; o MVP pode encolher (sem ADN) e ainda assim sair em 01/03 |

## 12. Decisões (tomadas em 21/12/2026)

1. **Nome**: `nfse-lite` no npm, escopo `@nfse-lite` para os satélites.
2. **Publicação**: GitHub pessoal.
3. **Licença**: MIT.
4. **Node mínimo**: 22.
5. **Certificado de teste**: o A1 da Codinova, usado só localmente para o E2E na produção restrita; fora do repositório e do CI público.
6. **Ritmo**: ~2 h por dia útil, em paralelo ao Codinova Global.
7. **DANFSe**: depois da 1.0, em `@nfse-lite/danfse`.

## 13. Próximos passos depois da aprovação

1. Baixar Anexo I, Anexo II, os XSDs e a NT 009 da página de produção restrita e conferir a seção 5.
2. ~~Ler o texto oficial do Ato Conjunto nº 7/2026 e fechar a tabela da seção 7.~~ Feito em 22/12/2026 (Atos nº 4 e nº 7 nos PDFs do CGIBS).
3. Rodar o spike da S0.

### Anotado na revisão do Codex (S1 e S2, clientes SEFIN e ADN)

- ~~**Verificar a assinatura da SEFIN**~~ **entregue em 22/12/2026** (anotado nas revisões de S2):
  - NFS-e, eventos (inclusive o `e105102`) e documentos do ADN;
  - canonicalizador de entrada C14N 1.0, inclusiva e exclusiva, conferido contra o `xmllint`;
  - estrutura estrita contra *signature wrapping*;
  - cadeia até a raiz ICP-Brasil v5 pelas AC da SERPRO embutidas, titular `*.nfse.gov.br`.

  Na produção restrita, a SEFIN assina com C14N exclusiva e devolve o texto da consulta de evento com dupla codificação UTF-8; o cliente conserta. Detalhes em `docs/sefin.md`. Revogação (LCR e OCSP) opcional, com falha fechada, entregue em 22/12/2026 (`assinatura.revogacao`).
- **Limpar o histórico antes de abrir o repositório:** o commit a369232 (na main) tem uma chave de acesso real num teste, já trocada por fictícia no commit seguinte.
