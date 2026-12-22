# Montador de DPS (`nfse-lite/montar`)

> 22/12/2026. `montarDps` transforma dados de negócio na `infDPS` do leiaute 1.02, com os campos derivados preenchidos e as regras da SEFIN que dá para conferir antes de enviar.

```ts
import { montarDps } from 'nfse-lite/montar';
import { gerarDps } from 'nfse-lite/dps';

const infDPS = montarDps({
  ambiente: 'producaoRestrita',
  prestador: { cnpj: '12.345.678/0001-95', im: '12345', municipio: '3550308', opSimpNac: '3' },
  tomador: {
    cnpj: '11.222.333/0001-81',
    nome: 'Cliente Ltda',
    endereco: { municipio: '3550308', cep: '01001-000', logradouro: 'Praça da Sé', numero: '1', bairro: 'Sé' },
  },
  serie: 900,
  numero: 7,
  servico: { cTribNac: '01.01.01', cNBS: '1.1502.20.00', descricao: 'Desenvolvimento de software sob encomenda.' },
  valores: { servico: '1500.00' },
  ibscbs: { cst: '000', cClassTrib: '000001', cIndOp: '100301' }, // opcional quando a regra não exige
});
const xml = await gerarDps('1.02', infDPS, { certificado }); // valida contra o leiaute e assina
```

O resultado é um objeto comum, tipado pelo leiaute: dá para ajustar qualquer campo (obra, evento, dedução, intermediário) antes do `gerarDps`.

## O que ele preenche

| Campo | Valor |
|---|---|
| `Id` | município + CNPJ/CPF + série + número, nas 45 posições |
| `dhEmi` | `emissao` (padrão: agora menos 30 s, porque a SEFIN recusa data no futuro) no fuso de Brasília, `-03:00` |
| `dCompet` | `competencia` (padrão: a data da emissão em Brasília) |
| `tpAmb`, `tpEmit`, `finNFSe`, `indDest`, `cLocEmi` | do ambiente; prestador emitente; NFS-e regular; destinatário = tomador; município do prestador |
| `regTrib` | `regApTribSN` 1 para ME/EPP quando omitido; `regEspTrib` 0 |
| `locPrest` | município do prestador, ou `municipioPrestacao`/`paisPrestacao` |
| `tribMun` | tributável e não retido, quando omitidos |
| `totTrib` | `indTotTrib` 0 (não informados), quando omitido |
| CNPJ, CPF, CEP, telefone, `cTribNac`, `cNBS` | sem máscara |
| valores | number ou string não negativos, sempre com 2 casas (`1500` e `'1500.5'` viram `1500.00` e `1500.50`); mais de 2 casas é erro, não arredondamento |

O grupo `IBSCBS` aceita a forma resumida (`cst`, `cClassTrib`, `cIndOp`) ou o grupo completo do leiaute.

## O que ele confere antes de enviar

A SEFIN tem mais de 600 regras de negócio. O montador confere uma lista fechada delas: as que dependem só dos dados da própria DPS e que mais aparecem. Tudo vira um único `ErroValidacao`, com o caminho do campo, como os erros do leiaute. As demais, a SEFIN recusa com o código, e o `explicarErros` (`nfse-lite/erros`) traduz.

- **Grupo IBS/CBS ausente quando a SEFIN o recusa:** usa `exigeIBSCBS` ([regras](regras.md)). Exemplos: regime normal desde 01/10/2026 (E0855), Simples desde 01/01/2027, locação (99.03) desde 01/01/2027. A mensagem traz a hipótese e a norma.
- **Grupo IBS/CBS sem código NBS** (E0322).
- **Regime do Simples:**
  - `regApTribSN` só para ME/EPP (E0162);
  - MEI sem regime especial (E0174).
- **Tomador:**
  - igual ao prestador (E0202);
  - estrangeiro sem o endereço no exterior (E0242);
  - motivo de NIF não informado igual a 0 (E0226);
  - sem CNPJ ou CPF e endereço nacional quando o ISS é retido pelo tomador (E0241).
- **Retenção do ISSQN:**
  - pelo intermediário sem o intermediário identificado por CNPJ/CPF e com endereço nacional (E0264, E0293);
  - na imunidade, na exportação ou na não incidência (E0580);
  - com prestador MEI (E0583).
- **Emissão no futuro** (E0008) e **competência depois da data de emissão.**
- **Exportação** (`tributacao` 3) **sem o país do resultado.**
- **Valores e identificação:** valor em reais mal formado; Id impossível (município, inscrição, série ou número fora do formato); `cTribNac` fora da lista nacional.

As mensagens trazem o campo e a regra, mas não o valor recusado, porque erro costuma ir para log.

O que depende de cadastro (CNPJ do tomador na Receita, convênio do município, alíquota parametrizada) só a SEFIN pode conferir.

## Tamanho

O montador fica num subpath próprio, para quem monta a `infDPS` por conta própria não carregar o montador nem as regras. O gate mede os dois caminhos de emissão (22/12/2026):

| Caminho | gzip |
|---|---|
| `cert` + `dps` + `sefin` | 40,8 KB |
| o mesmo + `montar` (com as regras do IBS/CBS) | 46,3 KB |

## Validado na SEFIN

Em 22/12/2026, na produção restrita, o `scripts/spike-emitir.ts --montar` montou pelo `montarDps` a mesma DPS montada à mão. As duas saíram iguais campo a campo, e a do montador foi enviada nos três cenários abaixo. Em cada um: emissão, reenvio idempotente, consultas, cancelamento e consulta do evento.

- nota nacional com IBS/CBS;
- exportação;
- nota nacional sem o grupo, de uma ME/EPP.
