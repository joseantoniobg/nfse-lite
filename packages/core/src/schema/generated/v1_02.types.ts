// Gerado por tools/xsd-codegen a partir de spec/xsd/1.02. Não edite: rode `pnpm codegen`.
// Tipos TS do leiaute, com a documentação oficial. Só tipos: custo zero em runtime.

/**
 * Tipo Benefício Municipal (BM):
 * 1) Isenção;
 * 2) Redução da BC em 'ppBM' %;
 * 3) Redução da BC em R$ 'vInfoBM';
 * 4) Alíquota Diferenciada de 'aliqDifBM' %;
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 */
export type TBMISSQN = '1' | '2' | '3' | '4';

/**
 * Código de tributação municipal do ISSQN
 * (padrão `[0-9]{3}`)
 */
export type TCCodTribMun = string;

/**
 * - `1`
 * - `2`
 * - `3`
 */
export type TCEmitRepres_indRepresentacao = '1' | '2' | '3';

/**
 * Descrição do Evento: Descrição do evento: "Cancelamento de NFS-e".
 * - `Cancelamento de NFS-e`
 */
export type TE101101_xDesc = 'Cancelamento de NFS-e';

/**
 * Descrição do evento: "Solicitação de Análise Fiscal para Cancelamento de NFS-e"
 * - `Solicitação de Análise Fiscal para Cancelamento de NFS-e`
 */
export type TE101103_xDesc = 'Solicitação de Análise Fiscal para Cancelamento de NFS-e';

/**
 * Descrição do Evento: Descrição do evento: "Cancelamento de NFS-e por Substituição".
 * - `Cancelamento de NFS-e por Substituição`
 */
export type TE105102_xDesc = 'Cancelamento de NFS-e por Substituição';

/**
 * Descrição do evento: "Cancelamento de NFS-e Deferido por Análise Fiscal"
 * - `Cancelamento de NFS-e Deferido por Análise Fiscal`
 */
export type TE105104_xDesc = 'Cancelamento de NFS-e Deferido por Análise Fiscal';

/**
 * Descrição do evento: "Cancelamento de NFS-e Indeferido por Análise Fiscal".
 * - `Cancelamento de NFS-e Indeferido por Análise Fiscal`
 */
export type TE105105_xDesc = 'Cancelamento de NFS-e Indeferido por Análise Fiscal';

/**
 * Descrição do evento: "Manifestação de NFS-e - Confirmação do Prestador".
 * - `Manifestação de NFS-e - Confirmação do Prestador`
 */
export type TE202201_xDesc = 'Manifestação de NFS-e - Confirmação do Prestador';

/**
 * Descrição do evento: "Manifestação de NFS-e - Rejeição do Prestador".
 * - `Manifestação de NFS-e - Rejeição do Prestador`
 */
export type TE202205_xDesc = 'Manifestação de NFS-e - Rejeição do Prestador';

/**
 * Descrição do evento: "Manifestação de NFS-e - Confirmação do Tomador".
 * - `Manifestação de NFS-e - Confirmação do Tomador`
 */
export type TE203202_xDesc = 'Manifestação de NFS-e - Confirmação do Tomador';

/**
 * Descrição do evento: "Manifestação de NFS-e - Rejeição do Tomador".
 * - `Manifestação de NFS-e - Rejeição do Tomador`
 */
export type TE203206_xDesc = 'Manifestação de NFS-e - Rejeição do Tomador';

/**
 * Descrição do evento: "Manifestação de NFS-e - Confirmação do Intermediário".
 * - `Manifestação de NFS-e - Confirmação do Intermediário`
 */
export type TE204203_xDesc = 'Manifestação de NFS-e - Confirmação do Intermediário';

/**
 * Descrição do evento: "Manifestação de NFS-e - Rejeição do Intermediário".
 * - `Manifestação de NFS-e - Rejeição do Intermediário`
 */
export type TE204207_xDesc = 'Manifestação de NFS-e - Rejeição do Intermediário';

/**
 * Descrição do evento: "Manifestação de NFS-e - Confirmação Tácita".
 * - `Manifestação de NFS-e - Confirmação Tácita`
 */
export type TE205204_xDesc = 'Manifestação de NFS-e - Confirmação Tácita';

/**
 * Descrição do evento: "Manifestação de NFS-e - Anulação da Rejeição".
 * - `Manifestação de NFS-e - Anulação da Rejeição`
 */
export type TE205208_xDesc = 'Manifestação de NFS-e - Anulação da Rejeição';

/**
 * Descrição do evento: "Cancelamento de NFS-e por Ofício"
 * - `Cancelamento de NFS-e por Ofício`
 */
export type TE305101_xDesc = 'Cancelamento de NFS-e por Ofício';

/**
 * Descrição do evento: "Bloqueio de NFS-e por Ofício".
 * - `Bloqueio de NFS-e por Ofício`
 */
export type TE305102_xDesc = 'Bloqueio de NFS-e por Ofício';

/**
 * Descrição do evento: "Desbloqueio de NFS-e por Ofício".
 * - `Desbloqueio de NFS-e por Ofício`
 */
export type TE305103_xDesc = 'Desbloqueio de NFS-e por Ofício';

/**
 * Tipo de parcela não integrante da base de cálculo do IBS e da CBS
 * 01 = Tributos inclusos no aluguel ou equivalente (Ex.: IPTU, Contribuição de melhoria) - apenas para NBS 1.1002.10.00 ou 1.1002.20.00
 * 02 = Emolumento incluso no aluguel ou equivalente - apenas para NBS 1.1002.10.00 ou 1.1002.20.00
 * 03 = Condomínio incluso no aluguel ou equivalente - apenas para NBS 1.1002.10.00 ou 1.1002.20.00
 * 04 = Redutor Social - apenas para a NBS 1.1002.10.00
 * 99 = Outras parcelas inclusas no aluguel ou equivalente
 * - `01`
 * - `02`
 * - `03`
 * - `04`
 * - `99`
 */
export type TSAjusteBCLocImoveis = '01' | '02' | '03' | '04' | '99';

/**
 * Tipo Ambiente gerador do evento:
 * 1- Prefeitura;
 * 2- Sefin Nacional;
 * 3- Ambiente Nacional.
 * - `1`
 * - `2`
 * - `3`
 */
export type TSAmbGeradorEvt = '1' | '2' | '3';

/**
 * Tipo Ambiente Gerador de NFS-e:
 * 1 - Prefeitura;
 * 2 - Sistema Nacional da NFS-e;
 * - `1`
 * - `2`
 */
export type TSAmbGeradorNFSe = '1' | '2';

/**
 * Bairro
 * (tamanho 1 a 60; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSBairro = string;

/**
 * Tipo Número do CAEPF
 * (tamanho 0 a 14; padrão `[0-9]{14}`)
 */
export type TSCAEPF = string;

/**
 * CEP
 * (padrão `[0-9]{8}`)
 */
export type TSCEP = string;

/**
 * Tipo Número do CNPJ
 * (tamanho 0 a 14; padrão `[0-9A-Z]{14}`)
 */
export type TSCNPJ = string;

/**
 * Tipo Número do CPF
 * (tamanho 0 a 11; padrão `[0-9]{11}`)
 */
export type TSCPF = string;

/**
 * Tipo Chave da Nota Fiscal de Serviço Eletrônica
 * (tamanho 0 a 50; padrão `[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]`)
 */
export type TSChaveNFSe = string;

/**
 * Cidade
 * (tamanho 1 a 60)
 */
export type TSCidade = string;

/** (tamanho 8) */
export type TSCodCIB = string;

/**
 * Código do motivo da solicitação de análise fiscal para cancelamento de NFS-e:
 * 1 - Erro na Emissão;
 * 2 - Serviço não Prestado;
 * 3 - Outros.
 * - `1`
 * - `2`
 * - `9`
 */
export type TSCodJustAnaliseFiscalCanc = '1' | '2' | '9';

/**
 * Resposta da análise da solicitação do cancelamento extemporâneo de NFS-e:
 * 1 - Cancelamento Extemporâneo Deferido.
 * - `1`
 */
export type TSCodJustAnaliseFiscalCancDef = '1';

/**
 * Resposta da análise da solicitação do cancelamento extemporâneo de NFS-e:
 * 1 - Cancelamento Extemporâneo Indeferido;
 * 2 - Cancelamento Extemporâneo Indeferido Sem Análise de Mérito.
 * - `1`
 * - `2`
 */
export type TSCodJustAnaliseFiscalCancIndef = '1' | '2';

/**
 * Código de justificativa de cancelamento:
 * 1 - Erro na Emissão;
 * 2 - Serviço não Prestado;
 * 9 - Outros;
 * - `1`
 * - `2`
 * - `9`
 */
export type TSCodJustCanc = '1' | '2' | '9';

/**
 * Código de justificativa para substituição de NFS-e:
 * 01 - Desenquadramento de NFS-e do Simples Nacional;
 * 02 - Enquadramento de NFS-e no Simples Nacional;
 * 03 - Inclusão Retroativa de Imunidade/Isenção para NFS-e;
 * 04 - Exclusão Retroativa de Imunidade/Isenção para NFS-e;
 * 05 - Rejeição de NFS-e pelo tomador ou pelo intermediário se responsável pelo recolhimento do tributo;
 * 99 - Outros;
 * - `01`
 * - `02`
 * - `03`
 * - `04`
 * - `05`
 * - `99`
 */
export type TSCodJustSubst = '01' | '02' | '03' | '04' | '05' | '99';

/**
 * Tipo com código que identifica a moeda conforme tabela do BACEN
 * (tamanho 0 a 3; padrão `[0-9]{3}`)
 */
export type TSCodMoeda = string;

/**
 * Motivo da Rejeição da NFS-e:
 * 1 - NFS-e em duplicidade;
 * 2 - NFS-e já emitida pelo tomador;
 * 3 - Não ocorrência do fato gerador;
 * 4 - Erro quanto a responsabilidade tributária;
 * 5 - Erro quanto ao valor do serviço, valor das deduções ou serviço prestado ou data do fato gerador;
 * 9 - Outros;
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 * - `9`
 */
export type TSCodMotivoRejeicao = '1' | '2' | '3' | '4' | '5' | '9';

/**
 * Tipo Código do Município segundo tabela IBGE
 * (padrão `[0-9]{7}`)
 */
export type TSCodMunIBGE = string;

/**
 * Código da lista de Nomenclatura Brasileira de Serviços (NBS)
 * (padrão `[0-9]{9}`)
 */
export type TSCodNBS = string;

/**
 * Motivo para não informação do NIF:
 * 0 - Não informado na nota de origem;
 * 1 - Dispensado do NIF;
 * 2 - Não exigência do NIF;
 * - `0`
 * - `1`
 * - `2`
 */
export type TSCodNaoNIF = '0' | '1' | '2';

/** (tamanho 1 a 30) */
export type TSCodObra = string;

/**
 * Tipo Código do País segundo tabela ISO
 * (padrão `[A-Z]{2}`)
 */
export type TSCodPaisISO = string;

/**
 * Código de tributação nacional do ISSQN:
 * Regra de formação - 6 dígitos numéricos sendo: 2 para Item (LC 116/2003), 2 para Subitem (LC 116/2003) e 2 para Desdobro Nacional
 * (padrão `[0-9]{6}`)
 */
export type TSCodTribNac = string;

/**
 * Código de enderaçamento postal
 * (tamanho 1 a 11)
 */
export type TSCodigoEndPostal = string;

/**
 * Código de evento da NFS-e
 * - `e101101`
 * - `e105102`
 * - `e105104`
 * - `e105105`
 * - `e305101`
 */
export type TSCodigoEventoNFSe = 'e101101' | 'e105102' | 'e105104' | 'e105105' | 'e305101';

/**
 * Tipo string genérico
 * (tamanho 1 a 20; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1} E [a-zA-Z0-9]{1,20}`)
 */
export type TSCodigoInternoContribuinte = string;

/**
 * Complemento
 * (tamanho 1 a 156; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSComplementoEndereco = string;

/** (tamanho 1 a 40) */
export type TSDRT = string;

/** Tipo data no formato AAAA-MM-DD */
export type TSData = string;

/** Data e Hora, formato UTC (AAAA-MM-DDThh:mm:ssTZD, onde TZD = +hh:mm ou -hh:mm) */
export type TSDateTimeUTC = string;

/**
 * Valor decimal com 1 a 15 dígitos mais 2 casas decimais
 * (padrão `0|0\.[0-9]{2}|[1-9]{1}[0-9]{0,14}(\.[0-9]{2})?`)
 */
export type TSDec15V2 = string;

/**
 * Valor decimal com sinal, com 1 a 15 dígitos mais 2 casas decimais
 * (padrão `-?(0|0\.[0-9]{2}|[1-9]{1}[0-9]{0,14}(\.[0-9]{2})?)`)
 */
export type TSDec15V2Neg = string;

/**
 * Valor decimal com 1 dígito mais 2 casas decimais
 * (padrão `0|[0-9]{1}(\.[0-9]{2})?`)
 */
export type TSDec1V2 = string;

/**
 * Valor decimal com 1 ou 2 dígitos mais 2 casas decimais
 * (padrão `0|0\.[0-9]{2}|[1-9]{1}[0-9]{0,1}(\.[0-9]{2})?`)
 */
export type TSDec2V2 = string;

/**
 * Valor decimal com 1 a 3 dígitos mais 2 casas decimais
 * (padrão `0|0\.[0-9]{2}|[1-9]{1}[0-9]{0,2}(\.[0-9]{2})?`)
 */
export type TSDec3V2 = string;

/**
 * Tipo string genérico
 * (tamanho 1 a 150; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1} E [\s\S]*[^\s][\s\S]*`)
 */
export type TSDesc150 = string;

/**
 * Tipo string genérico
 * (tamanho 1 a 2000; padrão `[\s\S!-ÿ]{1}[\s\S -ÿ]{0,}[\s\S!-ÿ]{1}|[\s\S!-ÿ]{1} E [\s\S]*[^\s][\s\S]*`)
 */
export type TSDesc2000 = string;

/**
 * Tipo string genérico
 * (tamanho 1 a 255; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1} E [\s\S]*[^\s][\s\S]*`)
 */
export type TSDesc255 = string;

/**
 * Tipo string genérico
 * (tamanho 1 a 600; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1} E [\s\S]*[^\s][\s\S]*`)
 */
export type TSDesc600 = string;

/**
 * Tipo string genérico
 * (tamanho 1 a 2000; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1} E [\s\S]*[^\s][\s\S]*`)
 */
export type TSDescInfCompl = string;

/**
 * Tipo string genérico
 * (tamanho 1 a 80; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSEmail = string;

/**
 * Emitente da DPS:
 * 1 - Prestador
 * 2 - Tomador
 * 3 - Intermediário
 * - `1`
 * - `2`
 * - `3`
 */
export type TSEmitenteDPS = '1' | '2' | '3';

/**
 * Compartilhar as informações da NFS-e gerada a partir desta DPS com a Secretaria de Comércio Exterior:
 * 0 - Não enviar para o MDIC;
 * 1 - Enviar para o MDIC;
 * - `0`
 * - `1`
 */
export type TSEnvMDIC = '0' | '1';

/**
 * Estado, província ou região
 * (tamanho 1 a 60)
 */
export type TSEstadoProvRegiao = string;

/**
 * Informar o identificador precedido do literal "DPS". A regra de formação do identificador de 45 posições da DPS é:
 * "DPS" + Cód.Mun (7) + Tipo de Inscrição Federal (1) + Inscrição Federal (14 - CPF completar com 000 à esquerda) + Série DPS (5)+ Núm. DPS (15)
 * (tamanho 0 a 45; padrão `DPS[0-9]{7}(1[0-9]{14}|2[0-9A-Z]{14})[0-9]{20}`)
 */
export type TSIdDPS = string;

/**
 * Identificador do evento: "EVT" + Chave de acesso(50) Tipo do evento (6) + Pedido de Registro do Evento(3) (nPedRegEvento)
 * (tamanho 0 a 62; padrão `EVT[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]{10}`)
 */
export type TSIdEvento = string;

/**
 * Informar o identificador precedido do literal "NFS". A regra de formação do identificador de 53 posições da NFS-e é:
 * "NFS" + Cód.Mun.(7) + Amb.Ger.(1) + Tipo de Inscrição Federal(1) + Inscrição Federal(14) + No.NFS-e(13) + AnoMes Emis.(4) + série DPS(5) + código alfanumérico aleatório(4)  + DV(1)
 * (tamanho 0 a 53; padrão `NFS[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]`)
 */
export type TSIdNFSe = string;

/**
 * Referência ao Id "Manifestação de rejeição da NFS-e" que originou o presente evento de anulação.
 * (padrão `[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]{7}`)
 */
export type TSIdNumEvento = string;

/**
 * O identificador do pedido de registro do evento é formado conforme a concatenação dos seguintes campos:
 * "PRE" + Chave de Acesso NFS-e + Tipo do evento + Número do Pedido de Registro do Evento (nPedRegEvento)
 * (tamanho 0 a 59; padrão `PRE[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9][0-9]{6}`)
 */
export type TSIdPedRegEvt = string;

/**
 * Identificação da Atividade de Evento (código identificador de evento determinado pela Administração Tributária Municipal)
 * (tamanho 1 a 30)
 */
export type TSIdeEvento = string;

/** (tamanho 1 a 30) */
export type TSInscImobFisc = string;

/** (tamanho 1 a 15) */
export type TSInscMun = string;

/**
 * Logradouro
 * (tamanho 1 a 255; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSLogradouro = string;

/**
 * Mecanismo de apoio/fomento ao Comércio Exterior utilizado pelo prestador do serviço:
 * 00 - Desconhecido (tipo não informado na nota de origem);
 * 01 - Nenhum;
 * 02 - ACC - Adiantamento sobre Contrato de Câmbio – Redução a Zero do IR e do IOF;
 * 03 - ACE – Adiantamento sobre Cambiais Entregues - Redução a Zero do IR e do IOF;
 * 04 - BNDES-Exim Pós-Embarque – Serviços;
 * 05 - BNDES-Exim Pré-Embarque - Serviços;
 * 06 - FGE - Fundo de Garantia à Exportação;
 * 07 - PROEX - EQUALIZAÇÃO
 * 08 - PROEX - Financiamento;
 * - `00`
 * - `01`
 * - `02`
 * - `03`
 * - `04`
 * - `05`
 * - `06`
 * - `07`
 * - `08`
 */
export type TSMecAFComExPrest = '00' | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08';

/**
 * Mecanismo de apoio/fomento ao Comércio Exterior utilizado pelo tomador do serviço:
 * 00 - Desconhecido (tipo não informado na nota de origem);
 * 01 - Nenhum;
 * 02 - Adm. Pública e Repr. Internacional;
 * 03 - Alugueis e Arrend. Mercantil de maquinas, equip., embarc. e aeronaves;
 * 04 - Arrendamento Mercantil de aeronave para empresa de transporte aéreo público;
 * 05 - Comissão a agentes externos na exportação;
 * 06 - Despesas de armazenagem, mov. e transporte de carga no exterior;
 * 07 - Eventos FIFA (subsidiária);
 * 08 - Eventos FIFA;
 * 09 - Fretes, arrendamentos de embarcações ou aeronaves e outros;
 * 10 - Material Aeronáutico;
 * 11 - Promoção de Bens no Exterior;
 * 12 - Promoção de Dest. Turísticos Brasileiros;
 * 13 - Promoção do Brasil no Exterior;
 * 14 - Promoção Serviços no Exterior;
 * 15 - RECINE;
 * 16 - RECOPA;
 * 17 - Registro e Manutenção de marcas, patentes e cultivares;
 * 18 - REICOMP;
 * 19 - REIDI;
 * 20 - REPENEC;
 * 21 - REPES;
 * 22 - RETAERO;
 * 23 - RETID;
 * 24 - Royalties, Assistência Técnica, Científica e Assemelhados;
 * 25 - Serviços de avaliação da conformidade vinculados aos Acordos da OMC;
 * 26 - ZPE;
 * - `00`
 * - `01`
 * - `02`
 * - `03`
 * - `04`
 * - `05`
 * - `06`
 * - `07`
 * - `08`
 * - `09`
 * - `10`
 * - `11`
 * - `12`
 * - `13`
 * - `14`
 * - `15`
 * - `16`
 * - `17`
 * - `18`
 * - `19`
 * - `20`
 * - `21`
 * - `22`
 * - `23`
 * - `24`
 * - `25`
 * - `26`
 */
export type TSMecAFComExToma = '00' | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24' | '25' | '26';

/**
 * Modo de Prestação:
 * 0 - Desconhecido (tipo não informado na nota de origem);
 * 1 - Transfronteiriço;
 * 2 - Consumo no Brasil;
 * 3 - Movimento Temporário de Pessoas Físicas;
 * 4 - Consumo no Exterior;
 * 5 - Consumo concomitante no território nacional e exterior;
 * - `0`
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 */
export type TSModoPrestacao = '0' | '1' | '2' | '3' | '4' | '5';

/**
 * Descrição do motivo da substituição da NFS-e
 * (tamanho 15 a 255; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSMotivo = string;

/**
 * Motivo da Emissão da DPS pelo Tomador/Intermediário:
 * 1 - Importação de Serviço;
 * 2 - Tomador/Intermediário obrigado a emitir NFS-e por legislação municipal;
 * 3 - Tomador/Intermediário emitindo NFS-e por recusa de emissão pelo prestador;
 * 4 - Tomador/Intermediário emitindo por rejeitar a NFS-e emitida pelo prestador;
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 */
export type TSMotivoEmisTI = '1' | '2' | '3' | '4';

/**
 * Vínculo da Operação à Movimentação Temporária de Bens:
 * 0 - Desconhecido (tipo não informado na nota de origem);
 * 1 - Não;
 * 2 - Vinculada - Declaração Única de Importação;
 * 3 - Vinculada - Declaração Única de Exportação;
 * - `0`
 * - `1`
 * - `2`
 * - `3`
 */
export type TSMovTempBens = '0' | '1' | '2' | '3';

/**
 * Código da Nomenclatura Comum do Mercosul (NCM) do bem móvel objeto da locação.
 * (tamanho 0 a 8; padrão `[0-9]{8}`)
 */
export type TSNCM = string;

/**
 * Tipo Número do DFS-e
 * (tamanho 0 a 13; padrão `[1-9]{1}[0-9]{0,12}`)
 */
export type TSNDFSe = string;

/** (tamanho 1 a 40) */
export type TSNIF = string;

/**
 * Tipo Número sequencial do documento
 * (tamanho 0 a 13; padrão `[1-9]{1}[0-9]{0,12}`)
 */
export type TSNNFSe = string;

/** (tamanho 1 a 150) */
export type TSNomeFantasia = string;

/** (tamanho 1 a 300) */
export type TSNomeRazaoSocial = string;

/**
 * Número com 3 dígitos
 * (tamanho 0 a 3; padrão `[0-9]{1}[0-9]{0,2}`)
 */
export type TSNum3Dig = string;

/**
 * Número com 7 dígitos
 * (tamanho 0 a 7; padrão `[0-9]{7}`)
 */
export type TSNum7Dig = string;

/**
 * Identificador do benefício parametrizado pelo município.
 * Trata-se de um identificador único que foi gerado pelo Sistema Nacional no momento em que o município de incidência do ISSQN incluiu o benefício no sistema.
 * Critério de formação do número de identificação de parâmetros municipais:
 * 7 dígitos - posição 1 a 7: número identificador do Município, conforme código IBGE;
 * 2 dígitos - posições 8 e 9 : número identificador do tipo de parametrização (01-legislação, 02-regimes especiais, 03-retenções, 04-outros benefícios);
 * 5 dígitos - posição 10 a 14 : número sequencial definido pelo sistema quando do registro específico do parâmetro dentro do tipo de parametrização no sistema;
 * (padrão `[0-9]{14}`)
 */
export type TSNumBeneficioMunicipal = string;

/**
 * Número da identificação do contrato de câmbio ou do documento que comprove o pagamento
 * (tamanho 0 a 20; padrão `[0-9]{1,20}`)
 */
export type TSNumContCambio = string;

/**
 * Número sequencial do documento gerado por ambiente gerador de DFe do município.
 * (padrão `[0-9]{1,13}`)
 */
export type TSNumDFe = string;

/**
 * Tipo Número do DPS
 * (tamanho 0 a 15; padrão `[1-9]{1}[0-9]{0,14}`)
 */
export type TSNumDPS = string;

/**
 * Número da Declaração Única de Exportação (DU-E)
 * (tamanho 14 a 14; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSNumDUE = string;

/**
 * Número da Declaração Única de Importação (DUIMP)
 * (tamanho 15 a 15; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSNumDUIMP = string;

/**
 * Número da identificação da fatura de serviços ou do documento que comprove a transação
 * (tamanho 0 a 20; padrão `[0-9]{1,20}`)
 */
export type TSNumFatura = string;

/**
 * Número do processo administrativo municipal vinculado à solicitação de cancelamento extemporâneo de NFS-e.
 * (tamanho 1 a 30; padrão `[0-9]{1,30}`)
 */
export type TSNumProcAdmAnaliseFiscalCanc = string;

/**
 * Número do processo judicial ou administrativo de suspensão da exigibilidade
 * (padrão `[0-9]{30}`)
 */
export type TSNumProcExigSuspensa = string;

/**
 * Número
 * (tamanho 1 a 60; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSNumeroEndereco = string;

/**
 * Opção para Exigibilidade Suspensa:
 * 1 - Exigibilidade Suspensa por Decisão Judicial;
 * 2 - Exigibilidade Suspensa por Processo Administrativo;
 * - `1`
 * - `2`
 */
export type TSOpExigSuspensa = '1' | '2';

/**
 * Situação perante o Simples Nacional:
 * 1 - Não Optante;
 * 2 - Optante - Microempreendedor Individual (MEI);
 * 3 - Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP);
 * - `1`
 * - `2`
 * - `3`
 */
export type TSOpSimpNac = '1' | '2' | '3';

/**
 * Processo de Emissão da DPS:
 * 1 - Emissão com aplicativo do contribuinte (via Web Service);
 * 2 - Emissão com aplicativo disponibilizado pelo fisco (Web);
 * 3 - Emissão com aplicativo disponibilizado pelo fisco (App);
 * - `1`
 * - `2`
 * - `3`
 */
export type TSProcEmissao = '1' | '2' | '3';

/**
 * Chave do Documento Fiscal Eletrônico
 * (tamanho 1 a 50)
 */
export type TSRTCChaveDFe = string;

/**
 * Código de Classificação Tributária
 * (padrão `[0-9]{6}`)
 */
export type TSRTCCodClassTrib = string;

/**
 * Código e Classificação do Crédito Presumido
 * (padrão `[0-9]{2}`)
 */
export type TSRTCCodCredPres = string;

/**
 * Código indicador da operação de fornecimento, conforme tabela "código indicador de operação"
 * (padrão `[0-9]{6}`)
 */
export type TSRTCCodIndOp = string;

/**
 * Código de Situação Tributária
 * (padrão `[0-9]{3}`)
 */
export type TSRTCCodSitTrib = string;

/**
 * Indicador da finalidade da emissão de NFS-e:
 * 0 - NFS-e regular;
 * - `0`
 */
export type TSRTCFinNFSe = '0';

/**
 * A respeito do Destinatário dos serviços:
 * 0 – o destinatário é o próprio tomador/adquirente identificado na NFS-e (tomador = adquirente = destinatário);
 * 1 – o destinatário não é o próprio adquirente, podendo ser outra pessoa, física ou jurídica (ou equiparada), ou um estabelecimento diferente do indicado como tomador (tomador = adquirente ≠ destinatário);
 * - `0`
 * - `1`
 */
export type TSRTCIndDest = '0' | '1';

/**
 * Indica operação de uso ou consumo pessoal (art. 57):
 * 0 - Não;
 * 1 - Sim;
 * - `0`
 * - `1`
 */
export type TSRTCIndFinal = '0' | '1';

/**
 * Documento fiscal a que se refere a chaveDfe que seja um dos documentos do Repositório Nacional:
 * 1 - NFS-e;
 * 2 - NF-e;
 * 3 - CT-e;
 * 9 - Outro;
 * - `1`
 * - `2`
 * - `3`
 * - `9`
 */
export type TSRTCTipoChaveDFe = '1' | '2' | '3' | '9';

/**
 * Tipo de Ajuste:
 * 2 – Materiais;
 * 5 – Repasse consorciado;
 * 6 – Repasse plano de saúde;
 * 7 – Serviços;
 * 8 – Subempreitada de mão de obra;
 * 9 - Profissional parceiro;
 * 99 – Outras deduções exclusivas do ISSQN;
 * 101 – Repasse de remuneração por intermediação de imóveis a demais corretores envolvidos na operação;
 * 102 – Repasse de valores a fornecedor relativo a fornecimento intermediado por agência de turismo;
 * 103 – Reembolso ou ressarcimento recebido por agência de propaganda e publicidade por valores pagos relativos a serviços de produção externa por conta e ordem de terceiro;
 * 104 – Reembolso ou ressarcimento recebido por agência de propaganda e publicidade por valores pagos relativos a serviços de mídia por conta e ordem de terceiro;
 * 105 – Glosa de Serviços de Saúde;
 * 199 – Outros reembolsos ou ressarcimentos recebidos por valores pagos relativos a operações por conta e ordem de terceiro;
 * - `2`
 * - `5`
 * - `6`
 * - `7`
 * - `8`
 * - `9`
 * - `99`
 * - `101`
 * - `102`
 * - `103`
 * - `104`
 * - `105`
 * - `199`
 */
export type TSRTCTpAjusteBC = '2' | '5' | '6' | '7' | '8' | '9' | '99' | '101' | '102' | '103' | '104' | '105' | '199';

/**
 * Tipo da cobrança das taxas e demais valores condominiais:
 * 01 - Condomínio Ordinário;
 * 02 - Condomínio Privativo;
 * 03 - Fundo De Promoção E Propaganda (FPP);
 * 04 - Impostos e Taxas;
 * 05 - Fundo de Reserva;
 * 99 - Outra Cobrança;
 * - `01`
 * - `02`
 * - `03`
 * - `04`
 * - `05`
 * - `99`
 */
export type TSRTCTpCobranca = '01' | '02' | '03' | '04' | '05' | '99';

/**
 * Tipo do desconto aplicado pelo Condomínio:
 * 1 - Desconto Incondicionado;
 * 2 - Desconto Condicionado;
 * - `1`
 * - `2`
 */
export type TSRTCTpDesconto = '1' | '2';

/**
 * Tipo de detalhamento da cobrança das taxas e demais valores condominiais:
 * 001 - Cond. Comum CRD;
 * 002 - Cond. Comum M2;
 * 003 - Cond. Comum Fixo;
 * 004 - Cond. Comum Fração;
 * 005 - Cond. Comum Percentual;
 * 006 - Condomínio CMM;
 * 007 - Energia Elétrica;
 * 008 - Água;
 * 009 - Ar Condicionado;
 * 010 - Telefone;
 * 011 - Internet;
 * 012 - Controle de Pragas;
 * 013 - Exaustão;
 * 014 - Gás;
 * 015 - IPTU;
 * 016 - Taxa Área;
 * 017 - Manutenção;
 * 018 - Multa;
 * 019 - Seguro;
 * 020 - Taxa Bombeiro;
 * 021 - Taxa Administração;
 * 022 - Taxa Foro;
 * 023 - Limpeza;
 * 024 - Taxa de Lixo;
 * 025 - Tapume;
 * 026 - Instalação Alarme;
 * 027 - Segurança;
 * 028 - Fundo de Promoção e Propaganda;
 * 029 - Análise de Projeto;
 * 030 - Fundo de Reserva;
 * 031 - Laudos e Vistorias;
 * 032 - Detecção de Fumaça;
 * 033 - Reanálise de Projeto;
 * 034 - Taxa Extra;
 * 035 - Área Vaga;
 * 036 - Condomínio Irrecuperável;
 * 999 - Outro;
 * - `001`
 * - `002`
 * - `003`
 * - `004`
 * - `005`
 * - `006`
 * - `007`
 * - `008`
 * - `009`
 * - `010`
 * - `011`
 * - `012`
 * - `013`
 * - `014`
 * - `015`
 * - `016`
 * - `017`
 * - `018`
 * - `019`
 * - `020`
 * - `021`
 * - `022`
 * - `023`
 * - `024`
 * - `025`
 * - `026`
 * - `027`
 * - `028`
 * - `029`
 * - `030`
 * - `031`
 * - `032`
 * - `033`
 * - `034`
 * - `035`
 * - `036`
 * - `999`
 */
export type TSRTCTpDetCobranca = '001' | '002' | '003' | '004' | '005' | '006' | '007' | '008' | '009' | '010' | '011' | '012' | '013' | '014' | '015' | '016' | '017' | '018' | '019' | '020' | '021' | '022' | '023' | '024' | '025' | '026' | '027' | '028' | '029' | '030' | '031' | '032' | '033' | '034' | '035' | '036' | '999';

/**
 * Tipo de ente governamental
 * Para administração pública direta e suas autarquias e fundações:
 * 1 - União;
 * 2 - Estado;
 * 3 - Distrito Federal;
 * 4 - Município;
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 */
export type TSRTCTpEnteGov = '1' | '2' | '3' | '4';

/**
 * Tipo de Operação com Entes Governamentais ou outros serviços sobre bens imóveis:
 * 1 – Fornecimento com pagamento posterior;
 * 2 - Recebimento do pagamento com fornecimento já realizado;
 * 3 – Fornecimento com pagamento já realizado;
 * 4 – Recebimento do pagamento com fornecimento posterior;
 * 5 – Fornecimento e recebimento do pagamento concomitantes;
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 */
export type TSRTCTpOper = '1' | '2' | '3' | '4' | '5';

/**
 * Tipos de Regimes Especiais de Tributação:
 * 0 - Nenhum;
 * 1 - Ato Cooperado (Cooperativa);
 * 2 - Estimativa;
 * 3 - Microempresa Municipal;
 * 4 - Notário ou Registrador;
 * 5 - Profissional Autônomo;
 * 6 - Sociedade de Profissionais;
 * 9 - Outros;
 * - `0`
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 * - `6`
 * - `9`
 */
export type TSRegEspTrib = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '9';

/**
 * Opção para que o contribuinte optante pelo Simples Nacional ME/EPP (opSimpNac = 3) possa indicar, ao emitir o documento fiscal, em qual regime de apuração os tributos federais e municipal estão inseridos, caso tenha ultrapassado algum sublimite ou limite definido para o Simples Nacional.
 * 1 – Regime de apuração dos tributos federais e municipal pelo SN;
 * 2 – Regime de apuração dos tributos federais pelo SN e ISSQN  por fora do SN conforme respectiva legislação municipal do tributo;
 * 3 – Regime de apuração dos tributos federais e municipal por fora do SN conforme respectivas legislações federal e municipal de cada tributo;
 * - `1`
 * - `2`
 * - `3`
 */
export type TSRegimeApuracaoSimpNac = '1' | '2' | '3';

/** (tamanho 0 a 5; padrão `[0-9]{1,4}|[0-8][0-9]{4}`) */
export type TSSerieDPS = string;

/**
 * Número do telefone do prestador:
 * Preencher com o Código DDD + número do telefone.
 * Nas operações com exterior é permitido informar o código do país + código da localidade + número do telefone
 * (padrão `[0-9]{6,20}`)
 */
export type TSTelefone = string;

/**
 * Tipos de ambiente do Sistema Nacional NFS-e:
 * 1 - Produção;
 * 2 - Homologação;
 * - `1`
 * - `2`
 */
export type TSTipoAmbiente = '1' | '2';

/**
 * Código de Situação Tributária do PIS/COFINS (CST):
 * 00 - Nenhum;
 * 01 - Operação Tributável com Alíquota Básica;
 * 02 - Operação Tributável com Alíquota Diferenciada;
 * 03 - Operação Tributável com Alíquota por Unidade de Medida de Produto;
 * 04 - Operação Tributável monofásica - Revenda a Alíquota Zero;
 * 05 - Operação Tributável por Substituição Tributária;
 * 06 - Operação Tributável a Alíquota Zero;
 * 07 - Operação Isenta da Contribuição;
 * 08 - Operação sem Incidência da Contribuição;
 * 09 - Operação com Suspensão da Contribuição;
 * 49 - Outras Operações de Saída;
 * 50 - Operação com Direito a Crédito – Vinculada Exclusivamente a Receita Tributada no Mercado Interno;
 * 51 - Operação com Direito a Crédito – Vinculada Exclusivamente a Receita Não-Tributada no Mercado Interno;
 * 52 - Operação com Direito a Crédito – Vinculada Exclusivamente a Receita de Exportação;
 * 53 - Operação com Direito a Crédito – Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno;
 * 54 - Operação com Direito a Crédito – Vinculada a Receitas Tributadas no Mercado Interno e de Exportação;
 * 55 - Operação com Direito a Crédito – Vinculada a Receitas Não Tributadas no Mercado Interno e de Exportação;
 * 56 - Operação com Direito a Crédito – Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno e de Exportação;
 * 60 - Crédito Presumido – Operação de Aquisição Vinculada Exclusivamente a Receita Tributada no Mercado Interno;
 * 61 - Crédito Presumido – Operação de Aquisição Vinculada Exclusivamente a Receita Não-Tributada no Mercado Interno;
 * 62 - Crédito Presumido – Operação de Aquisição Vinculada Exclusivamente a Receita de Exportação;
 * 63 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno;
 * 64 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Tributadas no Mercado Interno e de Exportação;
 * 65 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Não-Tributadas no Mercado Interno e de Exportação;
 * 66 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno e de Exportação;
 * 67 - Crédito Presumido – Outras Operações;
 * 70 - Operação de Aquisição sem Direito a Crédito;
 * 71 - Operação de Aquisição com Isenção;
 * 72 - Operação de Aquisição com Suspensão;
 * 73 - Operação de Aquisição a Alíquota Zero;
 * 74 - Operação de Aquisição sem Incidência da Contribuição;
 * 75 - Operação de Aquisição por Substituição Tributária;
 * 98 - Outras Operações de Entrada;
 * 99 - Outras Operações;
 * - `00`
 * - `01`
 * - `02`
 * - `03`
 * - `04`
 * - `05`
 * - `06`
 * - `07`
 * - `08`
 * - `09`
 * - `49`
 * - `50`
 * - `51`
 * - `52`
 * - `53`
 * - `54`
 * - `55`
 * - `56`
 * - `60`
 * - `61`
 * - `62`
 * - `63`
 * - `64`
 * - `65`
 * - `66`
 * - `67`
 * - `70`
 * - `71`
 * - `72`
 * - `73`
 * - `74`
 * - `75`
 * - `98`
 * - `99`
 */
export type TSTipoCST = '00' | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '49' | '50' | '51' | '52' | '53' | '54' | '55' | '56' | '60' | '61' | '62' | '63' | '64' | '65' | '66' | '67' | '70' | '71' | '72' | '73' | '74' | '75' | '98' | '99';

/**
 * Tipo de emissão da NFS-e:
 * 1 - Emissão normal no modelo da NFS-e Nacional;
 * 2 - Emissão original em leiaute próprio do município com transcrição para o modelo da NFS-e Nacional.
 * - `1`
 * - `2`
 */
export type TSTipoEmissao = '1' | '2';

/**
 * Identificação da Imunidade do ISSQN – somente para o caso de Imunidade.
 * Tipos de Imunidades:
 * 0 - Imunidade (tipo não informado na nota de origem);
 * 1 - Patrimônio, renda ou serviços, uns dos outros (CF88, Art 150, VI, a);
 * 2 - Templos de qualquer culto (CF88, Art 150, VI, b);
 * 3 - Patrimônio, renda ou serviços dos partidos políticos, inclusive suas fundações, das entidades sindicais dos trabalhadores, das instituições de educação e de assistência social, sem fins lucrativos, atendidos os requisitos da lei (CF88, Art 150, VI, c);
 * 4 - Livros, jornais, periódicos e o papel destinado a sua impressão (CF88, Art 150, VI, d);
 * 5 - Fonogramas e videofonogramas musicais produzidos no Brasil contendo obras musicais ou literomusicais de autores brasileiros e/ou obras em geral interpretadas por artistas brasileiros bem como os suportes materiais ou arquivos digitais que os contenham, salvo na etapa de replicação industrial de mídias ópticas de leitura a laser.   (CF88, Art 150, VI, e);
 * - `0`
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 */
export type TSTipoImunidadeISSQN = '0' | '1' | '2' | '3' | '4' | '5';

/**
 * Indicador de informação de valor total de tributos. Possui valor fixo igual a zero (indTotTrib=0).
 * Não informar nenhum valor estimado para os Tributos (Decreto 8.264/2014).
 * 0 - Não;
 * - `0`
 */
export type TSTipoIndTotTrib = '0';

/**
 * Tipo de retencao do ISSQN:
 * 1 - Não Retido;
 * 2 - Retido pelo Tomador;
 * 3 - Retido pelo Intermediario;
 * - `1`
 * - `2`
 * - `3`
 */
export type TSTipoRetISSQN = '1' | '2' | '3';

/**
 * Tipo de retencao do Pis/Cofins:
 * 0 - PIS/COFINS/CSLL Não Retidos;
 * 1 - PIS/COFINS Retidos;
 * 2 - PIS/COFINS Não Retidos;
 * 3 - PIS/COFINS/CSLL Retidos;
 * 4 - PIS/COFINS Retidos, CSLL Não Retido;
 * 5 - PIS Retido, COFINS/CSLL Não Retido;
 * 6 - COFINS Retido, PIS/CSLL Não Retido;
 * 7 - PIS Não Retido, COFINS/CSLL Retidos;
 * 8 - PIS/COFINS Não Retidos, CSLL Retido;
 * 9 - COFINS Não Retido, PIS/CSLL Retidos;
 * - `0`
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 * - `6`
 * - `7`
 * - `8`
 * - `9`
 */
export type TSTipoRetPISCofins = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

/**
 * Tributação do ISSQN sobre o serviço prestado:
 * 1 - Operação tributável;
 * 2 - Imunidade;
 * 3 - Exportação de serviço;
 * 4 - Não Incidência;
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 */
export type TSTribISSQN = '1' | '2' | '3' | '4';

/**
 * Tipo Sigla da UF
 * - `AC`
 * - `AL`
 * - `AM`
 * - `AP`
 * - `BA`
 * - `CE`
 * - `DF`
 * - `ES`
 * - `GO`
 * - `MA`
 * - `MG`
 * - `MS`
 * - `MT`
 * - `PA`
 * - `PB`
 * - `PE`
 * - `PI`
 * - `PR`
 * - `RJ`
 * - `RN`
 * - `RO`
 * - `RR`
 * - `RS`
 * - `SC`
 * - `SE`
 * - `SP`
 * - `TO`
 */
export type TSUF = 'AC' | 'AL' | 'AM' | 'AP' | 'BA' | 'CE' | 'DF' | 'ES' | 'GO' | 'MA' | 'MG' | 'MS' | 'MT' | 'PA' | 'PB' | 'PE' | 'PI' | 'PR' | 'RJ' | 'RN' | 'RO' | 'RR' | 'RS' | 'SC' | 'SE' | 'SP' | 'TO';

/**
 * Tipo Versão do Aplicativo que gerou o documento fiscal
 * (tamanho 1 a 20; padrão `[!-ÿ]{1}[ -ÿ]{0,}[!-ÿ]{1}|[!-ÿ]{1}`)
 */
export type TSVerAplic = string;

/**
 * Vínculo entre as partes no negócio:
 * 0 - Sem vínculo com o Tomador/Prestador
 * 1 - Controlada;
 * 2 - Controladora;
 * 3 - Coligada;
 * 4 - Matriz;
 * 5 - Filial ou sucursal;
 * 6 - Outro vínculo;
 * 9 - Desconhecido (tipo não informado na nota de origem);
 * - `0`
 * - `1`
 * - `2`
 * - `3`
 * - `4`
 * - `5`
 * - `6`
 * - `9`
 */
export type TSVincPrest = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '9';

/**
 * Situações possíveis:
 * 100 - NFS-e Gerada;
 * 102 - NFS-e de Decisão Judicial;
 * 103 - NFS-e Avulsa;
 * 107 - NFS-e MEI;
 * - `100`
 * - `102`
 * - `103`
 * - `107`
 */
export type TStat = '100' | '102' | '103' | '107';

/**
 * 1.02
 * (tamanho 0 a 4; padrão `1\.02`)
 */
export type TVerNFSe = string;

export type TCAtvEvento = {
  /** Descrição do evento Artístico, Cultural, Esportivo, etc */
  xNome: TSDesc255;
  /** Data de início da atividade de evento. Ano, Mês e Dia (AAAA-MM-DD) */
  dtIni: TSData;
  /** Data de fim da atividade de evento. Ano, Mês e Dia (AAAA-MM-DD) */
  dtFim: TSData;
  /** Código do município da localidade do evento. (Tabela do IBGE) */
  cMun?: TSCodMunIBGE | undefined;
} & (({
    /** Identificação da Atividade de Evento (código identificador de evento determinado pela Administração Tributária Municipal) */
    idAtvEvt: TSIdeEvento;
  } & { end?: never })
  | ({
    /** Grupo de informações relativas ao endereço da atividade, evento ou local do serviço prestado */
    end: TCEnderecoSimples;
  } & { idAtvEvt?: never }));

export type TCBeneficioMunicipal = {
  /**
   * Identificador do benefício parametrizado pelo município.
   * Trata-se de um identificador único que foi gerado pelo Sistema Nacional no momento em que o município de incidência do ISSQN incluiu o benefício no sistema.
   * Critério de formação do número de identificação de parâmetros municipais:
   * 7 dígitos - posição 1 a 7: número identificador do Município, conforme código IBGE;
   * 2 dígitos - posições 8 e 9 : número identificador do tipo de parametrização (01-legislação, 02-regimes especiais, 03-retenções, 04-outros benefícios);
   * 5 dígitos - posição 10 a 14 : número sequencial definido pelo sistema quando do registro específico do parâmetro dentro do tipo de parametrização no sistema;
   */
  nBM: TSNumBeneficioMunicipal;
} & (({
    /** Valor monetário informado pelo emitente para redução da base de cálculo (BC) do ISSQN devido a um Benefício Municipal (BM). */
    vRedBCBM?: TSDec15V2 | undefined;
  } & { pRedBCBM?: never })
  | ({
    /** Valor percentual informado pelo emitente para redução da base de cálculo (BC) do ISSQN devido a um Benefício Municipal (BM). */
    pRedBCBM?: TSDec3V2 | undefined;
  } & { vRedBCBM?: never }));

export type TCCServ = {
  /**
   * Código de tributação nacional do ISSQN, nos termos da LC 116/2003, conforme aba MUN.INCID_INFO.SERV. do ANEXO I
   * Regra de formação - 6 dígitos numéricos sendo: 2 para Item (LC 116/2003), 2 para Subitem (LC 116/2003) e 2 para Desdobro Nacional
   */
  cTribNac: TSCodTribNac;
  /** Código de tributação municipal do ISSQN */
  cTribMun?: TCCodTribMun | undefined;
  /** Código NBS correspondente ao serviço prestado, seguindo a versão 2.0, conforme Anexo B */
  cNBS?: TSCodNBS | undefined;
  /** Código interno do contribuinte */
  cIntContrib?: TSCodigoInternoContribuinte | undefined;
  /** Descrição completa do serviço prestado */
  xDescServ: TSDesc2000;
};

export type TCComExterior = {
  /**
   * Modo de Prestação:
   * 0 - Desconhecido (tipo não informado na nota de origem);
   * 1 - Transfronteiriço;
   * 2 - Consumo no Brasil;
   * 3 - Movimento Temporário de Pessoas Físicas;
   * 4 - Consumo no Exterior;
   * 5 - Consumo concomitante no território nacional e exterior;
   */
  mdPrestacao: TSModoPrestacao;
  /**
   * Vínculo entre as partes no negócio:
   * 0 - Sem vínculo com o Tomador/Prestador
   * 1 - Controlada;
   * 2 - Controladora;
   * 3 - Coligada;
   * 4 - Matriz;
   * 5 - Filial ou sucursal;
   * 6 - Outro vínculo;
   * 9 - Desconhecido (tipo não informado na nota de origem);
   */
  vincPrest: TSVincPrest;
  /** Identifica a moeda da transação comercial. O usuário deve informar o código da moeda. */
  tpMoeda: TSCodMoeda;
  /** Número da identificação da fatura de serviços ou do documento que comprove a transação (DECRETO Nº 12.955, DE 29 DE ABRIL DE 2026, Art. 74 § 1º ) */
  nFatura?: TSNumFatura | undefined;
  /** Valor total da fatura de serviços ou do documento que comprove a transação, expresso na moeda identificada em tpMoeda (DECRETO Nº 12.955, DE 29 DE ABRIL DE 2026, Art. 74, §1º). */
  vFatura?: TSDec15V2 | undefined;
  /**
   * Mecanismo de apoio/fomento ao Comércio Exterior utilizado pelo prestador do serviço:
   * 00 - Desconhecido (tipo não informado na nota de origem);
   * 01 - Nenhum;
   * 02 - ACC - Adiantamento sobre Contrato de Câmbio – Redução a Zero do IR e do IOF;
   * 03 - ACE – Adiantamento sobre Cambiais Entregues - Redução a Zero do IR e do IOF;
   * 04 - BNDES-Exim Pós-Embarque – Serviços;
   * 05 - BNDES-Exim Pré-Embarque - Serviços;
   * 06 - FGE - Fundo de Garantia à Exportação;
   * 07 - PROEX - EQUALIZAÇÃO
   * 08 - PROEX - Financiamento;
   */
  mecAFComexP: TSMecAFComExPrest;
  /**
   * Mecanismo de apoio/fomento ao Comércio Exterior utilizado pelo tomador do serviço:
   * 00 - Desconhecido (tipo não informado na nota de origem);
   * 01 - Nenhum;
   * 02 - Adm. Pública e Repr. Internacional;
   * 03 - Alugueis e Arrend. Mercantil de maquinas, equip., embarc. e aeronaves;
   * 04 - Arrendamento Mercantil de aeronave para empresa de transporte aéreo público;
   * 05 - Comissão a agentes externos na exportação;
   * 06 - Despesas de armazenagem, mov. e transporte de carga no exterior;
   * 07 - Eventos FIFA (subsidiária);
   * 08 - Eventos FIFA;
   * 09 - Fretes, arrendamentos de embarcações ou aeronaves e outros;
   * 10 - Material Aeronáutico;
   * 11 - Promoção de Bens no Exterior;
   * 12 - Promoção de Dest. Turísticos Brasileiros;
   * 13 - Promoção do Brasil no Exterior;
   * 14 - Promoção Serviços no Exterior;
   * 15 - RECINE;
   * 16 - RECOPA;
   * 17 - Registro e Manutenção de marcas, patentes e cultivares;
   * 18 - REICOMP;
   * 19 - REIDI;
   * 20 - REPENEC;
   * 21 - REPES;
   * 22 - RETAERO;
   * 23 - RETID;
   * 24 - Royalties, Assistência Técnica, Científica e Assemelhados;
   * 25 - Serviços de avaliação da conformidade vinculados aos Acordos da OMC;
   * 26 - ZPE;
   */
  mecAFComexT: TSMecAFComExToma;
  /**
   * Vínculo da Operação à Movimentação Temporária de Bens:
   * 0 - Desconhecido (tipo não informado na nota de origem);
   * 1 - Não;
   * 2 - Vinculada - Declaração Única de Importação;
   * 3 - Vinculada - Declaração Única de Exportação;
   */
  movTempBens: TSMovTempBens;
  /** Número da Declaração Única de Importação (DUIMP) */
  nDUIMP?: TSNumDUIMP | undefined;
  /** Número da Declaração Única de Exportação (DU-E) */
  nDUE?: TSNumDUE | undefined;
  /**
   * Indicador se a NFS-e deverá ser disponibilizada ao MDIC.
   * 0 - Não enviar para o MDIC;
   * 1 - Enviar para o MDIC;
   */
  mdic: TSEnvMDIC;
  /** Número da identificação do contrato de câmbio ou do documento que comprove o pagamento (Art. 74, § 1º, do DECRETO Nº 12.955, DE 29 DE ABRIL DE 2026, que Regulamenta a Contribuição Social sobre Bens e Serviços – CBS e dá outras providências.) */
  nContCambio?: TSNumContCambio | undefined;
};

export type TCDPS = {
  versao: TVerNFSe;
} & {
  infDPS: TCInfDPS;
};

export type TCDocAjusteBC = {
  /** Tipo de Ajuste */
  tpAjusteBC: TSRTCTpAjusteBC;
  /** Descrição do ajuste quando o tipo informado exige detalhamento */
  xTpAjusteBC?: TSDesc150 | undefined;
  /** Valor monetário total do documento informado (R$) */
  vTotDoc: TSDec15V2;
  /** Valor monetário efetivamente utilizado para ajuste de base(s) de cálculo do valor do serviço da NFS-e que está sendo emitida (R$) */
  vAjusteAplic: TSDec15V2;
  /** Data da emissão do documento dedutível. Ano, mês e dia (AAAA-MM-DD) */
  dtEmiDoc?: TSData | undefined;
  /** Data da competência do documento dedutível. Ano, mês e dia (AAAA-MM-DD) */
  dtCompDoc?: TSData | undefined;
  /** Grupo de informações do fornecedor do serviço prestado */
  fornec?: TCInfoPessoa | undefined;
} & (({
    /** Grupo de informações de documentos fiscais eletrônicos que se encontram no repositório nacional */
    dFeNacional: TCRTCListaDocDFe;
  } & { docFiscalOutro?: never; docOutro?: never })
  | ({
    /** Grupo de informações de documento fiscais, eletrônicos ou não, que não se encontram no repositório nacional */
    docFiscalOutro: TCRTCListaDocFiscalOutro;
  } & { dFeNacional?: never; docOutro?: never })
  | ({
    /** Grupo de informações de documento não fiscal */
    docOutro: TCRTCListaDocOutro;
  } & { dFeNacional?: never; docFiscalOutro?: never }));

export type TCEmitRepres = {
  indRepresentacao: TCEmitRepres_indRepresentacao;
} & (({
    CNPJ: TSCNPJ;
  } & { CPF?: never })
  | ({
    CPF: TSCPF;
  } & { CNPJ?: never }));

export type TCEmitente = {
  /** Número da inscrição municipal */
  IM?: TSInscMun | undefined;
  /** Nome / Razão Social do emitente. */
  xNome: TSNomeRazaoSocial;
  /** Nome / Fantasia do emitente. */
  xFant?: TSNomeFantasia | undefined;
  /** Grupo de informações do endereço nacional do Emitente da NFS-e */
  enderNac: TCEnderecoEmitente;
  /**
   * Número do telefone do emitente.
   * (Preencher com o Código DDD + número do telefone.
   * Nas operações com exterior é permitido informar o código do país + código da localidade + número do telefone)
   */
  fone?: TSTelefone | undefined;
  /** E-mail do emitente. */
  email?: TSEmail | undefined;
} & (({
    /** Número do CNPJ do emitente da NFS-e. */
    CNPJ: TSCNPJ;
  } & { CPF?: never })
  | ({
    /** Número do CPF do emitente da NFS-e. */
    CPF: TSCPF;
  } & { CNPJ?: never }));

export type TCEnderExt = {
  /** Código do país (Tabela de Países ISO) */
  cPais: TSCodPaisISO;
  /** Código alfanumérico do Endereçamento Postal no exterior do prestador do serviço. */
  cEndPost: TSCodigoEndPostal;
  /** Nome da cidade no exterior do prestador do serviço. */
  xCidade: TSCidade;
  /** Estado, província ou região da cidade no exterior do prestador do serviço. */
  xEstProvReg: TSEstadoProvRegiao;
};

export type TCEnderExtSimples = {
  /** Código alfanumérico do Endereçamento Postal no exterior do prestador do serviço. */
  cEndPost: TSCodigoEndPostal;
  /** Nome da cidade no exterior do prestador do serviço. */
  xCidade: TSCidade;
  /** Estado, província ou região da cidade no exterior do prestador do serviço. */
  xEstProvReg: TSEstadoProvRegiao;
};

export type TCEnderImovel = {
  /** Código numérico do Endereçamento Postal nacional (CEP) do endereço do imóvel. */
  CEP: TSCEP;
  /** Tipo e nome do logradouro do endereço do imóvel. */
  xLgr: TSLogradouro;
  /** Número no logradouro do endereço do imóvel. */
  nro: TSNumeroEndereco;
  /** Complemento do endereço do imóvel. */
  xCpl?: TSComplementoEndereco | undefined;
  /** Bairro do endereço do imóvel. */
  xBairro?: TSBairro | undefined;
};

export type TCEnderNac = {
  /** Código do município, conforme Tabela do IBGE */
  cMun: TSCodMunIBGE;
  /** Número do CEP */
  CEP: TSCEP;
};

export type TCEnderObraEvento = {
  /** Tipo e nome do logradouro da localização do imóvel */
  xLgr: TSLogradouro;
  /** Número do imóvel */
  nro: TSNumeroEndereco;
  /** Complemento do endereço */
  xCpl?: TSComplementoEndereco | undefined;
  /** Bairro */
  xBairro: TSBairro;
} & (({
    /** Número do CEP */
    CEP: TSCEP;
  } & { endExt?: never })
  | ({
    /** Grupo de informações específicas de endereço no exterior */
    endExt: TCEnderExtSimples;
  } & { CEP?: never }));

export type TCEndereco = {
  /** Tipo e nome do logradouro da localização do imóvel */
  xLgr: TSLogradouro;
  /** Número do imóvel */
  nro: TSNumeroEndereco;
  /** Complemento do endereço */
  xCpl?: TSComplementoEndereco | undefined;
  /** Bairro */
  xBairro: TSBairro;
} & (({
    /** Grupo de informações específicas de endereço nacional */
    endNac: TCEnderNac;
  } & { endExt?: never })
  | ({
    /** Grupo de informações específicas de endereço no exterior */
    endExt: TCEnderExt;
  } & { endNac?: never }));

export type TCEnderecoEmitente = {
  /** Tipo e nome do logradouro da localização do imóvel */
  xLgr: TSLogradouro;
  /** Número do imóvel */
  nro: TSNumeroEndereco;
  /** Complemento do endereço */
  xCpl?: TSComplementoEndereco | undefined;
  /** Bairro */
  xBairro: TSBairro;
  /** Código do município, conforme Tabela do IBGE */
  cMun: TSCodMunIBGE;
  /** Sigla da unidade da federação do município do endereço do emitente. */
  UF: TSUF;
  /** Número do CEP */
  CEP: TSCEP;
};

export type TCEnderecoSimples = {
  /** Tipo e nome do logradouro da localização do imóvel */
  xLgr: TSLogradouro;
  /** Número do imóvel */
  nro: TSNumeroEndereco;
  /** Complemento do endereço */
  xCpl?: TSComplementoEndereco | undefined;
  /** Bairro */
  xBairro: TSBairro;
} & (({
    /** Número do CEP */
    CEP: TSCEP;
  } & { endExt?: never })
  | ({
    /** Grupo de informações específicas de endereço no exterior */
    endExt: TCEnderExtSimples;
  } & { CEP?: never }));

export type TCEvento = {
  versao: TVerNFSe;
} & {
  infEvento: TCInfEvento;
};

export type TCExigSuspensa = {
  /**
   * Opção para Exigibilidade Suspensa:
   * 1 - Exigibilidade Suspensa por Decisão Judicial;
   * 2 - Exigibilidade Suspensa por Processo Administrativo;
   */
  tpSusp: TSOpExigSuspensa;
  /** Número do processo judicial ou administrativo de suspensão da exigibilidade */
  nProcesso: TSNumProcExigSuspensa;
};

export type TCInfDPS = {
  Id: TSIdDPS;
} & {
  /** Identificação do Ambiente: 1 - Produção; 2 - Homologação */
  tpAmb: TSTipoAmbiente;
  /** Data e hora da emissão do DPS. Data e hora no formato UTC (Universal Coordinated Time): AAAA-MM-DDThh:mm:ssTZD */
  dhEmi: TSDateTimeUTC;
  /** Versão do aplicativo que gerou o DPS */
  verAplic: TSVerAplic;
  /** Número do equipamento emissor do DPS ou série do DPS */
  serie: TSSerieDPS;
  /** Número do DPS */
  nDPS: TSNumDPS;
  /** Data em que se iniciou a prestação do serviço: Dia, mês e ano (AAAAMMDD) */
  dCompet: TSData;
  /** Emitente da DPS: 1 - Prestador; 2 - Tomador; 3 - Intermediário */
  tpEmit: TSEmitenteDPS;
  /**
   * Motivo da Emissão da DPS pelo Tomador/Intermediário:
   * 1 - Importação de Serviço;
   * 2 - Tomador/Intermediário obrigado a emitir NFS-e por legislação municipal;
   * 3 - Tomador/Intermediário emitindo NFS-e por recusa de emissão pelo prestador;
   * 4 - Tomador/Intermediário emitindo por rejeitar a NFS-e emitida pelo prestador;
   */
  cMotivoEmisTI?: TSMotivoEmisTI | undefined;
  /** Indicador da finalidade da emissão de NFS-e */
  finNFSe: TSRTCFinNFSe;
  /** Chave de Acesso da NFS-e rejeitada pelo Tomador/Intermediário. */
  chNFSeRej?: TSChaveNFSe | undefined;
  /**
   * O código de município utilizado pelo Sistema Nacional NFS-e é o código definido para cada município pertencente ao ""Anexo V – Tabela de Código de Municípios do IBGE"", que consta ao final do Manual de Orientação ao Contribuinte do ISSQN para a Sefin Nacional NFS-e.
   * O município emissor da NFS-e é aquele município em que o emitente da DPS está cadastrado e autorizado a "emitir uma NFS-e", ou seja, emitir uma DPS para que o sistema nacional valide as informações nela prestadas e gere a NFS-e correspondente para o emitente.
   * Para que o sistema nacional emita a NFS-e o município emissor deve ser conveniado e estar ativo no sistema nacional. Além disso o convênio do município deve permitir que os contribuintes do município utilize os emissores públicos do Sistema Nacional NFS-e
   */
  cLocEmi: TSCodMunIBGE;
  /** Dados da NFS-e a ser substituída */
  subst?: TCSubstituicao | undefined;
  /** Grupo de informações do DPS relativas ao Prestador de Serviços */
  prest: TCInfoPrestador;
  /** Grupo de informações do DPS relativas ao Tomador de Serviços */
  toma?: TCInfoPessoa | undefined;
  /** A respeito do Destinatário dos serviços */
  indDest: TSRTCIndDest;
  /** Grupo de informações relativas ao Destinatário */
  dest?: TCRTCInfoDest | undefined;
  /** Grupo de informações do DPS relativas ao Intermediário de Serviços */
  interm?: TCInfoPessoa | undefined;
  /** Grupo de informações do DPS relativas ao Serviço Prestado */
  serv: TCServ;
  /** Grupo de informações relativas à valores do serviço prestado */
  valores: TCInfoValores;
  /** Grupo de informações declaradas pelo emitente referentes ao IBS e à CBS */
  IBSCBS?: TCRTCInfoIBSCBS | undefined;
};

export type TCInfEvento = {
  Id: TSIdEvento;
} & {
  /** Versão do aplicativo que gerou o evento */
  verAplic: TSVerAplic;
  /**
   * Ambiente gerador do evento:
   * 1 - Sistema próprio do município;
   * 2 - Sefin Nacional NFS-e;
   * 3 - ADN NFS-e;
   */
  ambGer: TSAmbGeradorEvt;
  /**
   * Número sequencial do evento para o mesmo tipo de evento.
   * Para os eventos que ocorrem somente uma vez, como é o caso do cancelamento, o nSeqEvento = 001.
   * Para os eventos que possam existir mais de um evento do mesmo tipo o ambiente gerador deverá numerar de forma sequencial.
   */
  nSeqEvento: TSNum3Dig;
  /**
   * Data/Hora do registro do evento.
   * Data e hora no formato UTC (Universal Coordinated Time): AAAA-MM-DDThh:mm:ssTZD
   */
  dhProc: TSDateTimeUTC;
  /** Número sequencial do documento gerado por ambiente gerador de DFSe do município */
  nDFSe: TSNumDFe;
  /** Grupo de informações do representante do emitente. */
  emitRepres?: TCEmitRepres | undefined;
  /** Leiaute do pedido de registro do evento gerado pelo autor do evento */
  pedRegEvento: TCPedRegEvt;
};

export type TCInfNFSe = {
  Id: TSIdNFSe;
} & {
  /** Descrição do código do IBGE do município emissor da NFS-e. */
  xLocEmi: TSDesc150;
  /** Descrição do local da prestação do serviço. */
  xLocPrestacao: TSDesc150;
  /**
   * Número sequencial por tipo de emitente da NFS-e.
   * A Sefin Nacional NFS-e irá gerar o número da NFS-e de forma sequencial por emitente. Por se tratar de um ambiente altamente transacional, a Sefin Nacional NFS-e não irá reutilizar números inutilizados durante a geração da NFS-e.
   */
  nNFSe: TSNNFSe;
  /**
   * O código de município utilizado pelo Sistema Nacional NFS-e é o código definido para cada município pertencente ao ""Anexo V – Tabela de Código de Municípios do IBGE"", que consta ao final do Manual de Orientação ao Contribuinte do ISSQN para a Sefin Nacional NFS-e.
   * O município de incidência do ISSQN é determinado automaticamente pelo sistema, conforme regras do aspecto espacial da lei complementar federal (LC 116/03) que são válidas para todos  os municípios.
   * http://www.planalto.gov.br/ccivil_03/Leis/LCP/Lcp116.htm
   */
  cLocIncid?: TSCodMunIBGE | undefined;
  /** A descrição do código de município utilizado pelo Sistema Nacional NFS-e é o nome de cada município pertencente ao "Anexo V – Tabela de Código de Municípios do IBGE", que consta ao final do Manual de Orientação ao Contribuinte do ISSQN para a Sefin Nacional NFS-e. */
  xLocIncid?: TSDesc150 | undefined;
  /** Descrição do código de tributação nacional do ISSQN. */
  xTribNac: TSDesc600;
  /** Descrição do código de tributação municipal do ISSQN. */
  xTribMun?: TSDesc600 | undefined;
  /** Descrição do código da NBS. */
  xNBS?: TSDesc600 | undefined;
  /** Versão do aplicativo que gerou a NFS-e */
  verAplic: TSVerAplic;
  /** Ambiente gerador da NFS-e */
  ambGer: TSAmbGeradorNFSe;
  /** Versão da Calculadora de Tributos (IBS/CBS) que gerou a NFS-e. */
  verCalcIBSCBS?: TSVerAplic | undefined;
  /**
   * Processo de Emissão da DPS:
   * 1 - Emissão com aplicativo do contribuinte (via Web Service);
   * 2 - Emissão com aplicativo disponibilizado pelo fisco (Web);
   * 3 - Emissão com aplicativo disponibilizado pelo fisco (App);
   */
  tpEmis: TSTipoEmissao;
  /**
   * Processo de Emissão da DPS:
   * 1 - Emissão com aplicativo do contribuinte (via Web Service);
   * 2 - Emissão com aplicativo disponibilizado pelo fisco (Web);
   * 3 - Emissão com aplicativo disponibilizado pelo fisco (App);
   */
  procEmi?: TSProcEmissao | undefined;
  /** Código do Status da mensagem */
  cStat: TStat;
  /** Data/Hora da validação da DPS e geração da NFS-e. Data e hora no formato UTC (Universal Coordinated Time):AAAA-MM-DDThh:mm:ssTZD */
  dhProc: TSDateTimeUTC;
  /** Número sequencial do documento gerado por ambiente gerador de DFSe do múnicípio. */
  nDFSe: TSNDFSe;
  /** Grupo de informações da DPS relativas ao emitente da NFS-e */
  emit: TCEmitente;
  /** Grupo de informações do representante do emitente. */
  emitRepres?: TCEmitRepres | undefined;
  /** Grupo de valores referentes ao Serviço Prestado */
  valores: TCValoresNFSe;
  /** Uso da Administração Tributária Municipal. */
  xOutInf?: TSDesc2000 | undefined;
  /** Grupo de informações geradas pelo sistema referentes ao IBS e à CBS */
  IBSCBS?: TCRTCIBSCBS | undefined;
  /** Grupo de informações da DPS relativas ao serviço prestado */
  DPS: TCDPS;
};

export type TCInfPedReg = {
  Id: TSIdPedRegEvt;
} & {
  /**
   * Tipo de ambiente:
   * 1 - Produção;
   * 2 - Homologação;
   */
  tpAmb: TSTipoAmbiente;
  /** Versão do aplicativo que gerou o pedido de registro de evento */
  verAplic: TSVerAplic;
  /** Data e hora do evento no formato AAAA-MM-DDThh:mm:ssTZD (UTC - Universal Coordinated Time, onde TZD pode ser -02:00 (Fernando de Noronha), -03:00 (Brasília) ou -04:00 (Manaus), no horário de verão serão -01:00, -02:00 e -03:00. Ex.: 2010-08-19T13:00:15-03:00. */
  dhEvento: TSDateTimeUTC;
  /** Identificador da NFS-e à qual o evento será vinculado */
  chNFSe: TSChaveNFSe;
} & (({
    /**
     * Número de inscrição federal (CNPJ) do autor do evento.
     * CNPJ do autor do evento (parte interessada ou pessoa que figure na NFS-e.
     * O autor do evento não é o procurador)
     */
    CNPJAutor: TSCNPJ;
  } & { CPFAutor?: never })
  | ({
    /**
     * Número de inscrição federal (CPF) do autor do evento.
     * CPF do autor do evento (parte interessada ou pessoa que figure na NFS-e como prestador, tomador, intermediário.
     * O autor do evento poderá ser o procurador)
     */
    CPFAutor: TSCPF;
  } & { CNPJAutor?: never })) & (({
    /** Evento de cancelamento */
    e101101: TE101101;
  } & { e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Evento de cancelamento por substituição */
    e105102: TE105102;
  } & { e101101?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Solicitação de Análise Fiscal para Cancelamento de NFS-e */
    e101103: TE101103;
  } & { e101101?: never; e105102?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Cancelamento de NFS-e Deferido por Análise Fiscal */
    e105104: TE105104;
  } & { e101101?: never; e105102?: never; e101103?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Cancelamento de NFS-e Indeferido por Análise Fiscal */
    e105105: TE105105;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Confirmação do Prestador */
    e202201: TE202201;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Confirmação do Tomador */
    e203202: TE203202;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Confirmação do Intermediário */
    e204203: TE204203;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Confirmação Tácita */
    e205204: TE205204;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Rejeição do Prestador */
    e202205: TE202205;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Rejeição do Tomador */
    e203206: TE203206;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Rejeição do Intermediário */
    e204207: TE204207;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e205208?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Anulação da Rejeição */
    e205208: TE205208;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e305101?: never; e305102?: never; e305103?: never })
  | ({
    /** Cancelamento de NFS-e por Ofício */
    e305101: TE305101;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305102?: never; e305103?: never })
  | ({
    /** Bloqueio de NFS-e por Ofício */
    e305102: TE305102;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305103?: never })
  | ({
    /** Desbloqueio de NFS-e por Ofício */
    e305103: TE305103;
  } & { e101101?: never; e105102?: never; e101103?: never; e105104?: never; e105105?: never; e202201?: never; e203202?: never; e204203?: never; e205204?: never; e202205?: never; e203206?: never; e204207?: never; e205208?: never; e305101?: never; e305102?: never }));

export type TCInfoAjusteBC = {
  /** Grupo de informações de documento utilizado para ajuste dos valores de base de cálculo (ISSQN e/ou IBS/CBS) */
  documentos?: TCListaDocAjusteBC | undefined;
  /** Valor monetário padrão para ajuste dos valores de base de cálculo do IBS/CBS nos casos de Comércio Exterior. */
  vAjusteBCIBSCBSComExt?: TSDec15V2Neg | undefined;
} & (({
    /** Valor percentual padrão para ajuste dos valores de base de cálculo do ISSQN */
    pAjusteBCISSQN: TSDec3V2;
  } & { vAjusteBCISSQN?: never })
  | ({
    /** Valor monetário padrão para ajuste dos valores de base de cálculo do ISSQN */
    vAjusteBCISSQN: TSDec15V2;
  } & { pAjusteBCISSQN?: never })
  | { pAjusteBCISSQN?: never; vAjusteBCISSQN?: never });

export type TCInfoCompl = {
  /** Identificador de Documento de Responsabilidade Técnica: ART, RRT, DRT, Outros. */
  idDocTec?: TSDRT | undefined;
  /** Chave da nota, número identificador da nota, número do contrato ou outro identificador de documento emitido pelo prestador de serviços, que subsidia a emissão dessa nota pelo tomador do serviço ou intermediário (preenchimento obrigatório caso a nota esteja sendo emitida pelo Tomador ou intermediário do serviço). */
  docRef?: TSDesc255 | undefined;
  /** Número do  pedido/ordem de compra/ordem de serviço/projeto que autorize a prestação do serviço em operações B2B - Informação de interesse do tomador do serviço para controle e gestão da Negociação */
  xPed?: TSNumeroEndereco | undefined;
  /** Grupo de itens do pedido/ordem de compra/ordem de serviço/projeto */
  gItemPed?: TCInfoItemPed | undefined;
  /** Informações complementares */
  xInfComp?: TSDescInfCompl | undefined;
};

export type TCInfoItemPed = {
  /** Número do item do  pedido/ordem de compra/ordem de serviço/projeto - Identificação do número do item do pedido ou ordem de compra destacado e xPed */
  xItemPed: TSNumeroEndereco[];
};

export type TCInfoObra = {
  /** Inscrição imobiliária fiscal (código fornecido pela Prefeitura Municipal para a identificação da obra ou para fins de recolhimento do IPTU) */
  inscImobFisc?: TSInscImobFisc | undefined;
} & (({
    /**
     * Número de identificação da obra.
     * Cadastro Nacional de Obras (CNO) ou Cadastro Específico do INSS (CEI).
     */
    cObra: TSCodObra;
  } & { cCIB?: never; end?: never })
  | ({
    /** Código do Cadastro Imobiliário Brasileiro - CIB. */
    cCIB: TSCodCIB;
  } & { cObra?: never; end?: never })
  | ({
    /** Grupo de informações do endereço da obra do serviço prestado */
    end: TCEnderObraEvento;
  } & { cObra?: never; cCIB?: never }));

/** Informações das pessoas envolvidas na NFS-e. Pode ser o tomador, o intermediário ou o fornecedor (dedução/redução) */
export type TCInfoPessoa = {
  /** Número do Cadastro de Atividade Econômica da Pessoa Física (CAEPF) */
  CAEPF?: TSCAEPF | undefined;
  /** Número da inscrição municipal */
  IM?: TSInscMun | undefined;
  /** Nome/Nome Empresarial */
  xNome?: TSNomeRazaoSocial | undefined;
  /** Dados de endereço */
  end?: TCEndereco | undefined;
  /**
   * Número do telefone do prestador:
   * Preencher com o Código DDD + número do telefone.
   * Nas operações com exterior é permitido informar o código do país + código da localidade + número do telefone)
   */
  fone?: TSTelefone | undefined;
  /** E-mail */
  email?: TSEmail | undefined;
} & (({
    /** Número do CNPJ */
    CNPJ: TSCNPJ;
  } & { CPF?: never; NIF?: never; cNaoNIF?: never })
  | ({
    /** Número do CPF */
    CPF: TSCPF;
  } & { CNPJ?: never; NIF?: never; cNaoNIF?: never })
  | ({
    /** Número de Identificação Fiscal fornecido por órgão de administração tributária no exterior */
    NIF: TSNIF;
  } & { CNPJ?: never; CPF?: never; cNaoNIF?: never })
  | ({
    /**
     * Motivo para não informação do NIF:
     * 0 - Não informado na nota de origem;
     * 1 - Dispensado do NIF;
     * 2 - Não exigência do NIF;
     */
    cNaoNIF: TSCodNaoNIF;
  } & { CNPJ?: never; CPF?: never; NIF?: never }));

/** Informações do prestador da NFS-e. Difere das demais pessoas por causa das informações de regimes de tributação */
export type TCInfoPrestador = {
  /** Número do Cadastro de Atividade Econômica da Pessoa Física (CAEPF) do prestador do serviço. */
  CAEPF?: TSCAEPF | undefined;
  /** Número da inscrição municipal */
  IM?: TSInscMun | undefined;
  /** Nome/Nome Empresarial do prestador */
  xNome?: TSNomeRazaoSocial | undefined;
  /** Dados de endereço do prestador */
  end?: TCEndereco | undefined;
  /**
   * Número do telefone do prestador:
   * Preencher com o Código DDD + número do telefone.
   * Nas operações com exterior é permitido informar o código do país + código da localidade + número do telefone)
   */
  fone?: TSTelefone | undefined;
  /** E-mail */
  email?: TSEmail | undefined;
  /** Grupo de informações relativas aos regimes de tributação do prestador de serviços */
  regTrib: TCRegTrib;
} & (({
    /** Número do CNPJ */
    CNPJ: TSCNPJ;
  } & { CPF?: never; NIF?: never; cNaoNIF?: never })
  | ({
    /** Número do CPF */
    CPF: TSCPF;
  } & { CNPJ?: never; NIF?: never; cNaoNIF?: never })
  | ({
    /** Número de Identificação Fiscal fornecido por órgão de administração tributária no exterior */
    NIF: TSNIF;
  } & { CNPJ?: never; CPF?: never; cNaoNIF?: never })
  | ({
    /**
     * Motivo para não informação do NIF:
     * 0 - Não informado na nota de origem;
     * 1 - Dispensado do NIF;
     * 2 - Não exigência do NIF;
     */
    cNaoNIF: TSCodNaoNIF;
  } & { CNPJ?: never; CPF?: never; NIF?: never }));

export type TCInfoRefNFSe = {
  /** Chave da NFS-e referenciada */
  refNFSe: TSChaveNFSe[];
};

export type TCInfoTributacao = {
  /** Grupo de informações relacionados ao Imposto Sobre Serviços de Qualquer Natureza - ISSQN */
  tribMun: TCTribMunicipal;
  /** Grupo de informações de outros tributos relacionados ao serviço prestado */
  tribFed?: TCTribFederal | undefined;
  /** Grupo de informações para totais aproximados dos tributos relacionados ao serviço prestado */
  totTrib: TCTribTotal;
};

export type TCInfoValores = {
  /** Grupo de informações relativas aos valores do serviço prestado */
  vServPrest: TCVServPrest;
  /** Grupo de informações relativas aos descontos condicionados e incondicionados */
  vDescCondIncond?: TCVDescCondIncond | undefined;
  /** Grupo de informações relativas ao valores para ajuste dos valores de base de cálculo */
  vAjusteBC?: TCInfoAjusteBC | undefined;
  /** Grupo de informações relacionados aos tributos relacionados ao serviço prestado */
  trib?: TCInfoTributacao | undefined;
};

export type TCListaDocAjusteBC = {
  /** Grupo de informações de documento utilizado para ajuste dos valores de base de cálculo (ISSQN e/ou IBS/CBS) */
  docAjusteBC: TCDocAjusteBC[];
};

export type TCLocPrest = ({
    /** Código do município onde o serviço foi prestado (tabela do IBGE) */
    cLocPrestacao: TSCodMunIBGE;
  } & { cPaisPrestacao?: never })
  | ({
    /** Código do país onde o serviço foi prestado (Tabela de Países ISO) */
    cPaisPrestacao: TSCodPaisISO;
  } & { cLocPrestacao?: never });

export type TCNFSe = {
  versao: TVerNFSe;
} & {
  infNFSe: TCInfNFSe;
};

export type TCPedRegEvt = {
  versao: TVerNFSe;
} & {
  infPedReg: TCInfPedReg;
};

export type TCRTCCobrancaCondominio = {
  /**
   * Tipo da cobrança:
   * 01 - Condomínio Ordinário;
   * 02 - Condomínio Privativo;
   * 03 - Fundo De Promoção E Propaganda (FPP);
   * 04 - Impostos e Taxas;
   * 05 - Fundo de Reserva;
   * 99 - Outra Cobrança;
   */
  tpCobranca: TSRTCTpCobranca;
  /**
   * Descrição do tipo da cobrança.
   * Somente deve ser informado quando tpCobranca = 99 (Outra Cobrança).
   */
  xTpCobranca?: TSDesc150 | undefined;
  /**
   * Valor da cobrança em R$.
   * O somatório dos valores informados em vCobranca resultará no valor da operação (vServ).
   * vCobranca = ∑ vDetCobranca (quando informado)
   */
  vCobranca: TSDec15V2;
  /** Grupo de informações relativas ao detalhamento das cobranças. */
  gDetCobranca?: TCRTCDetCobrancaCondominio[] | undefined;
};

export type TCRTCDescontoCondominio = {
  /**
   * Tipo do desconto:
   * 1 - Desconto Incondicionado;
   * 2 - Desconto Condicionado;
   */
  tpDesconto: TSRTCTpDesconto;
  /** Descrição do tipo do desconto aplicado pelo Condomínio. */
  xTpDesconto: TSDesc150;
  /**
   * Valor do desconto em R$.
   * Os valores informados em vDesconto devem corresponder aos valores de vDescIncond e vDescCond, conforme o tipo de desconto (tpDesconto) informado.
   */
  vDesconto: TSDec15V2;
};

export type TCRTCDetCobrancaCondominio = {
  /**
   * Tipo de detalhamento da cobrança (ver domínio em TSRTCTpDetCobranca).
   * A informação do grupo de detalhamento das cobranças (gDetCobranca) é facultativa. Contudo, caso seja informado,
   * o valor de tpDetCobranca deve ter correlação com o valor informado em tpCobranca:
   * - Se tpCobranca = 01 então tpDetCobranca = (001, 002, 003, 004, 005, 006, 018, 035, 036 ou 999);
   * - Se tpCobranca = 02 então tpDetCobranca = (007, 008, 009, 010, 011, 012, 013, 014, 017, 018, 019, 023, 025, 026, 027, 029, 031, 032, 033, 034 ou 999);
   * - Se tpCobranca = 03 então tpDetCobranca = (018, 028 ou 999);
   * - Se tpCobranca = 04 então tpDetCobranca = (015, 016, 020, 021, 022, 024 ou 999);
   * - Se tpCobranca = 05 então tpDetCobranca = (018, 030 ou 999);
   * - Se tpCobranca = 99 então tpDetCobranca pode ter qualquer valor;
   */
  tpDetCobranca: TSRTCTpDetCobranca;
  /**
   * Descrição do tipo de detalhamento da cobrança.
   * Somente deve ser informado quando tpDetCobranca = 999.
   */
  xTpDetCobranca?: TSDesc150 | undefined;
  /** Valor detalhado da cobrança em R$ que irá compor vCobranca */
  vDetCobranca: TSDec15V2;
};

export type TCRTCIBSCBS = {
  /** Código IBGE da localidade de incidência do IBS/CBS (local da operação) */
  cLocalidadeIncid?: TSCodMunIBGE | undefined;
  /** Nome da localidade de incidência do IBS/CBS */
  xLocalidadeIncid?: TSDesc600 | undefined;
  /** Percentual de redução de aliquota em compra governamental */
  pRedutor?: TSDec2V2 | undefined;
  /** Grupo de valores brutos referentes ao IBS/CBS */
  valores?: TCRTCValoresIBSCBS | undefined;
  /** Grupo de Totalizadores */
  totCIBS: TCRTCTotalCIBS;
};

export type TCRTCInfoBensMoveis = {
  /** Código da Nomenclatura Comum do Mercosul (NCM) do bem móvel objeto da locação. */
  cNCMBemMovel: TSNCM;
  /** Descrição do Bem Móvel objeto da locação. */
  xNCMBemMovel: TSDesc150;
  /** Quantidade do Bem Móvel objeto da locação. */
  qtdNCMBemMovel: TSNum3Dig;
};

export type TCRTCInfoCondominios = {
  /**
   * Data de vencimento original
   * Ano, Mês e Dia (AAAA-MM-DD)
   * (Informar a data de vencimento original das taxas e demais valores condominiais cobrados do condômino)
   */
  dVencOrig: TSData;
  /** Grupo de informações das cobranças das taxas e demais valores condominiais cobrados do condômino. */
  gCobranca: TCRTCCobrancaCondominio[];
  /** Grupo de informações dos descontos concedidos nas taxas e demais valores condominiais cobrados do condômino. */
  gDesconto?: TCRTCDescontoCondominio[] | undefined;
};

export type TCRTCInfoDest = {
  /** Nome / Nome Empresarial do destinatário */
  xNome: TSDesc150;
  /** Grupo de informações do endereço do destinatário do serviço. */
  end?: TCEndereco | undefined;
  /**
   * Número do telefone do destinatário.
   * (Preencher com o Código DDD + número do telefone. Nas operações com exterior é permitido informar o
   * código do país + código da localidade + número do telefone)
   */
  fone?: TSTelefone | undefined;
  /** E-mail do destinatário. */
  email?: TSEmail | undefined;
} & (({
    /** Código da inscrição no Cadastro Nacional de Pessoa Jurídica (CNPJ) do destinatário de serviço */
    CNPJ: TSCNPJ;
  } & { CPF?: never; NIF?: never; cNaoNIF?: never })
  | ({
    /** Número da inscrição no Cadastro Nacional de Pessoa Física (CPF) do destinatário do serviço */
    CPF: TSCPF;
  } & { CNPJ?: never; NIF?: never; cNaoNIF?: never })
  | ({
    /** Número de identificação fiscal fornecido por órgão de administração tributária no exterior */
    NIF: TSNIF;
  } & { CNPJ?: never; CPF?: never; cNaoNIF?: never })
  | ({
    /**
     * Motivo para não informação do NIF:
     * 0 - Não informado na nota de origem;
     * 1 - Dispensado do NIF;
     * 2 - Não exigência do NIF;
     */
    cNaoNIF: TSCodNaoNIF;
  } & { CNPJ?: never; CPF?: never; NIF?: never }));

export type TCRTCInfoIBSCBS = {
  /** Indica operação de uso ou consumo pessoal (art. 57) */
  indFinal?: TSRTCIndFinal | undefined;
  /** Código indicador da operação de fornecimento, conforme tabela "código indicador de operação" */
  cIndOp?: TSRTCCodIndOp | undefined;
  /** Tipo de Operação com Entes Governamentais ou outros serviços sobre bens imóveis */
  tpOper?: TSRTCTpOper | undefined;
  /** Grupo de NFS-e referenciadas */
  gRefNFSe?: TCInfoRefNFSe | undefined;
  /** Tipo de ente governamental */
  tpEnteGov?: TSRTCTpEnteGov | undefined;
  /** Grupo de informações de operações relacionadas a bens imóveis, exceto obras */
  imovel?: TCRTCInfoImovel | undefined;
  /** Grupo de informações relativas aos bens móveis objetos de locação */
  bensMoveis?: TCRTCInfoBensMoveis[] | undefined;
  /**
   * Grupo de informações relativas às operações de condomínios.
   * Grupo só é admitido quando se tratar de atividades de condomínio - subitem 99.05 do cTribNac.
   */
  condominios?: TCRTCInfoCondominios | undefined;
  /** Grupo de informações relativas aos valores do serviço prestado para IBS e CBS */
  valores: TCRTCInfoValoresIBSCBS;
};

export type TCRTCInfoImovel = {
  /** Código do município do endereço do imóvel (Tabela do IBGE) */
  cMun: TSCodMunIBGE;
  /** Grupo de informações relativas às operações de locação, cessão onerosa ou arrendamento de bens imóveis */
  gLocacao?: TCRTCLocacaoImovel | undefined;
  /** Grupo de informações relativas às unidades imobiliárias objeto da operação */
  gUnidImob?: TCRTCUnidadesImobiliarias[] | undefined;
};

export type TCRTCInfoTribIBSCBS = {
  /** Código de Situação Tributária do IBS e da CBS */
  CST: TSRTCCodSitTrib;
  /** Código de Classificação Tributária do IBS e da CBS */
  cClassTrib: TSRTCCodClassTrib;
  /** Grupo de informações relacionadas ao IBS e à CBS */
  gIBSCBS?: TCRTCInfoTributosSitClas | undefined;
};

export type TCRTCInfoTributosDif = {
  /** Percentual de diferimento para o IBS estadual */
  pDifUF: TSDec3V2;
  /** Percentual de diferimento para o IBS municipal */
  pDifMun: TSDec3V2;
  /** Percentual de diferimento para a CBS */
  pDifCBS: TSDec3V2;
};

export type TCRTCInfoTributosSitClas = {
  /** Código e Classificação do Crédito Presumido: IBS e CBS */
  cCredPres?: TSRTCCodCredPres | undefined;
  /** Grupo de informações da Tributação Regular */
  gTribRegular?: TCRTCInfoTributosTribRegular | undefined;
  /** Grupo de informações relacionadas ao diferimento para IBS e CBS */
  gDif?: TCRTCInfoTributosDif | undefined;
};

export type TCRTCInfoTributosTribRegular = {
  /** Código de Situação Tributária do IBS e da CBS de tributação regular */
  CSTReg: TSRTCCodSitTrib;
  /** Código da Classificação Tributária do IBS e da CBS de tributação regular */
  cClassTribReg: TSRTCCodClassTrib;
};

export type TCRTCInfoValoresIBSCBS = {
  /** Grupo de informações de tributação do IBS e da CBS */
  trib: TCRTCInfoTribIBSCBS;
};

export type TCRTCListaDocDFe = {
  /** Documento fiscal a que se refere a chaveDfe que seja um dos documentos do Repositório Nacional */
  tipoChaveDFe: TSRTCTipoChaveDFe;
  /**
   * Descrição da DF-e a que se refere a chaveDfe que seja um dos documentos do Repositório Nacional
   * Deve ser preenchido apenas quando "tipoChaveDFe = 9 (Outro)"
   */
  xTipoChaveDFe?: TSDesc255 | undefined;
  /** Chave do Documento Fiscal eletrônico do repositório nacional referenciado para os casos de operações já tributadas */
  chaveDFe: TSRTCChaveDFe;
};

export type TCRTCListaDocFiscalOutro = {
  /** Código do município emissor do documento fiscal que não se encontra no repositório nacional */
  cMunDocFiscal: TSNum7Dig;
  /** Número do documento fiscal que não se encontra no repositório nacional */
  nDocFiscal: TSDesc255;
  /** Descrição do documento fiscal */
  xDocFiscal: TSDesc255;
};

export type TCRTCListaDocOutro = {
  /** Número do documento não fiscal */
  nDoc: TSDesc255;
  /** Descrição do documento não fiscal */
  xDoc: TSDesc255;
};

export type TCRTCLocacaoImovel = {
  /** Percentual de Copropriedade (Caso só haja um locador, cedente ou arrendador, informar o Percentual de Copropriedade de 100%) */
  pCopropriedade: TSDec3V2;
  /** Valor total da operação com bem imóvel (Informar o valor total da operação de locação, cessão onerosa ou arrendamento de bens imóveis, associado ao aluguel, renda ou equivalente, conforme art. 255 da LC 214/2025). Não deverá ser inserido neste campo o valor proporcional do coproprietário. */
  vTotOper: TSDec15V2;
  /** Valor total do Desconto Incondicionado (Informar o valor total do desconto incondicionado na operação de locação, cessão onerosa ou arrendamento de bens imóveis) */
  vDescIncondTot?: TSDec15V2 | undefined;
  /** Valor total do Desconto Condicionado (Informar o valor total do desconto incondicionado na operação de locação, cessão onerosa ou arrendamento de bens imóveis) */
  vDescCondTot?: TSDec15V2 | undefined;
  /** Data de vencimento original Ano, Mês e Dia (AAAA-MM-DD) (Informar data de vencimento original do aluguel, renda ou equivalente na operação de locação, cessão onerosa ou arrendamento de bens imóveis) */
  dVencOrig?: TSData | undefined;
};

export type TCRTCTotalCBS = {
  /** Grupo de valores referentes ao crédito presumido para CBS */
  gCBSCredPres?: TCRTCTotalCBSCredPres | undefined;
  /**
   * Total do Diferimento CBS
   * vDifCBS = vCBS x pDifCBS
   */
  vDifCBS?: TSDec15V2 | undefined;
  /**
   * Total valor da CBS da União
   * vCBS = vBC x (pCBS ou pAliqEfetCBS)
   */
  vCBS: TSDec15V2;
};

export type TCRTCTotalCBSCredPres = {
  /** Alíquota do crédito presumido para a CBS */
  pCredPresCBS: TSDec2V2;
  /**
   * Valor do Crédito Presumido da CBS
   * vCredPresCBS = vBC x pCredPresCBS
   */
  vCredPresCBS: TSDec15V2;
};

export type TCRTCTotalCIBS = {
  /**
   * Valor Total da NF considerando os impostos por fora: IBS e CBS
   * O IBS e a CBS são por fora, por isso seus valores devem ser adicionados ao valor total da NF
   * vTotNF = vLiq (em 2026)
   * vTotNF = vLiq + vCBS + vIBSTot (a partir de 2027)
   */
  vTotNF: TSDec15V2;
  /** Grupo de valores referentes ao IBS */
  gIBS?: TCRTCTotalIBS | undefined;
  /** Grupo de valores referentes à CBS */
  gCBS?: TCRTCTotalCBS | undefined;
  /** Grupo de informações de tributação regular */
  gTribRegular?: TCRTCTotalTribRegular | undefined;
  /** Grupo de informações da composição do valor do IBS e da CBS em compras governamentais */
  gTribCompraGov?: TCRTCTotalTribCompraGov | undefined;
};

export type TCRTCTotalIBS = {
  /**
   * Valor total do IBS.
   * vIBSTot = vIBSUF + vIBSMun
   */
  vIBSTot: TSDec15V2;
  /** Grupo de valores referentes ao crédito presumido para IBS */
  gIBSCredPres?: TCRTCTotalIBSCredPres | undefined;
  /** Grupo de valores referentes ao IBS Estadual */
  gIBSUFTot: TCRTCTotalIBSUF;
  /** Grupo de valores referentes ao IBS Municipal */
  gIBSMunTot: TCRTCTotalIBSMun;
};

export type TCRTCTotalIBSCredPres = {
  /** Alíquota do crédito presumido para o IBS */
  pCredPresIBS: TSDec2V2;
  /**
   * Valor do Crédito Presumido para o IBS
   * vCredPresIBS = vBC x pCredPresIBS
   */
  vCredPresIBS: TSDec15V2;
};

export type TCRTCTotalIBSMun = {
  /**
   * Total do Diferimento do IBS municipal
   * vDifMun = vIBSMun x pDifMun
   */
  vDifMun?: TSDec15V2 | undefined;
  /**
   * Total valor do IBS municipal
   * vIBSMun = vBC x (pIBSMun ou pAliqEfetMun)
   */
  vIBSMun: TSDec15V2;
};

export type TCRTCTotalIBSUF = {
  /**
   * Total do Diferimento do IBS estadual
   * vDifUF = vIBSUF x pDifUF
   */
  vDifUF?: TSDec15V2 | undefined;
  /**
   * Total valor do IBS estadual
   * vIBSUF = vBC x (pIBSUF ou pAliqEfetUF)
   */
  vIBSUF: TSDec15V2;
};

export type TCRTCTotalTribCompraGov = {
  /** Alíquota do IBS de competência do Estado */
  pIBSUF: TSDec2V2;
  /** Valor do Tributo do IBS da UF calculado */
  vIBSUF: TSDec15V2;
  /** Alíquota do IBS de competência do Município */
  pIBSMun: TSDec2V2;
  /** Valor do Tributo do IBS do Município calculado */
  vIBSMun: TSDec15V2;
  /** Alíquota da CBS */
  pCBS: TSDec2V2;
  /** Valor do Tributo da CBS calculado */
  vCBS: TSDec15V2;
};

export type TCRTCTotalTribRegular = {
  /** Alíquota efetiva de tributação regular do IBS estadual */
  pAliqEfeRegIBSUF: TSDec2V2;
  /**
   * Valor da tributação regular do IBS estadual
   * vTribRegIBSUF = vBC x pAliqEfeRegIBSUF
   */
  vTribRegIBSUF: TSDec15V2;
  /** Alíquota efetiva de tributação regular do IBS municipal */
  pAliqEfeRegIBSMun: TSDec2V2;
  /**
   * Valor da tributação regular do IBS municipal
   * vTribRegIBSMun = vBC x pAliqEfeRegIBSMun
   */
  vTribRegIBSMun: TSDec15V2;
  /** Alíquota efetiva de tributação regular da CBS */
  pAliqEfeRegCBS: TSDec2V2;
  /**
   * Valor da tributação regular da CBS
   * vTribRegCBS = vBC x pAliqEfeRegCBS
   */
  vTribRegCBS: TSDec15V2;
};

export type TCRTCUnidadesImobiliarias = {
  /** Inscrição imobiliária fiscal (código fornecido pela Prefeitura Municipal para a identificação da obra ou para fins de recolhimento do IPTU) */
  inscImobFisc?: TSInscImobFisc | undefined;
  /** Grupo de informações relativas a valores de ajuste (dedução/redução) da Base de Cálculo do IBS e da CBS referentes às operações de locação, cessão onerosa ou arrendamento de bens imóveis */
  gAjusteBCLocImoveis?: TCRTCValoresBCImoveis[] | undefined;
} & (({
    /** Código do Cadastro Imobiliário Brasileiro - CIB */
    cCIB: TSCodCIB;
  } & { end?: never })
  | ({
    /** Grupo de informações do endereço do imóvel. */
    end: TCEnderImovel;
  } & { cCIB?: never }));

export type TCRTCValoresBCImoveis = {
  /**
   * Tipo de parcela não integrante da base de cálculo do IBS e da CBS;
   * 01 = Tributos inclusos no aluguel ou equivalente (Ex.: IPTU, Contribuição de melhoria) - apenas para NBS 1.1002.10.00 ou 1.1002.20.00;
   * 02 = Emolumento incluso no aluguel ou equivalente - apenas para NBS 1.1002.10.00 ou 1.1002.20.00;
   * 03 = Condomínio incluso no aluguel ou equivalente - apenas para NBS 1.1002.10.00 ou 1.1002.20.00;
   * 04 = Redutor Social - apenas para a NBS 1.1002.10.00;
   * 99 = Outras parcelas inclusas no aluguel ou equivalente;
   */
  tpAjusteBCLocImoveis: TSAjusteBCLocImoveis;
  /** Descrição do tipo de parcela não integrante da base de cálculo do IBS e da CBS quando a opção for "99  = Outras parcelas inclusas no aluguel ou equivalente". */
  xTpAjusteBCLocImoveis?: TSDesc150 | undefined;
  /** Valor monetário utilizado para não inclusão na base de cálculo do IBS e da CBS da NFS-e que está sendo emitida (R$). (Informar o valor total da parcela não integrante da base de cálculo - IPTU, Condomínio, Redutor social, etc. -, não devendo ser inserido o valor proporcional do coproprietário) */
  vAjusteBCLocImoveis: TSDec15V2;
};

export type TCRTCValoresIBSCBS = {
  /**
   * Valor da base de cálculo (BC) do IBS/CBS antes das reduções para cálculo do tributo bruto
   * vBC = vServ - descIncond – (vCalcAjusteBCIBSCBS ou vCalcAjusteBCLocImoveis) – vISSQN + (vAjusteBCIBSCBSComExt) – vPIS - vCOFINS (até 2026)
   * ou
   * vBC = vServ - descIncond – (vCalcAjusteBCIBSCBS ou vCalcAjusteBCLocImoveis) – vISSQN + (vAjusteBCIBSCBSComExt) (a partir de 2027 até 2032)
   */
  vBC?: TSDec15V2 | undefined;
  /** Valor monetário (R$) total relativo aos valores de ajuste (dedução/redução) da Base de Cálculo do IBS e da CBS referentes às operações de locação, cessão onerosa ou arrendamento de bens imóveis. Apenas para os subitens 99.03. */
  vCalcAjusteBCLocImoveis?: TSDec15V2 | undefined;
  /**
   * Valor monetário (R$) total relativo a glosa de serviços de saúde ou a operações de terceiros, objeto de reembolso,
   * repasse ou ressarcimento pelo recebedor, devidamente referenciados, e que não integram da base de cálculo (BC) do IBS e da CBS.
   */
  vCalcAjusteBCIBSCBS?: TSDec15V2 | undefined;
  /** Grupo de Informações relativas aos valores do IBS Estadual */
  uf: TCRTCValoresIBSCBSUF;
  /** Grupo de Informações relativas aos valores do IBS Municipal */
  mun: TCRTCValoresIBSCBSMun;
  /** Grupo de Informações relativas aos valores da CBS */
  fed: TCRTCValoresIBSCBSFed;
};

export type TCRTCValoresIBSCBSFed = {
  /** Alíquota da União para CBS parametrizada no sistema */
  pCBS: TSDec2V2;
  /** Percentual da redução de alíquota da CBS */
  pRedAliqCBS?: TSDec3V2 | undefined;
  /**
   * pAliqEfetCBS = pCBS x (1 - pRedAliqCBS) x (1 - pRedutor)
   * Se pRedAliqCBS não for informado na DPS, então pAliqEfetCBS é a própria pCBS
   */
  pAliqEfetCBS: TSDec2V2;
};

export type TCRTCValoresIBSCBSMun = {
  /** Alíquota do Município para IBS da localidade de incidência parametrizada no sistema */
  pIBSMun: TSDec2V2;
  /** Percentual de redução de alíquota municipal */
  pRedAliqMun?: TSDec3V2 | undefined;
  /**
   * pAliqEfetMun = pIBSMun x (1 - pRedAliqMun) x (1 - pRedutor)
   * Se pRedAliqMun não for informado na DPS, então pAliqEfetMun é a própria pIBSMun
   */
  pAliqEfetMun: TSDec2V2;
};

export type TCRTCValoresIBSCBSUF = {
  /** Alíquota da UF para IBS da localidade de incidência parametrizada no sistema */
  pIBSUF: TSDec2V2;
  /** Percentual de redução de alíquota estadual */
  pRedAliqUF?: TSDec3V2 | undefined;
  /**
   * pAliqEfetUF = pIBSUF x (1 - pRedAliqUF) x (1 - pRedutor)
   * Se pRedAliqUF não for informado na DPS, então pAliqEfetUF é a própria pIBSUF
   */
  pAliqEfetUF: TSDec2V2;
};

export type TCRegTrib = {
  /**
   * Situação perante o Simples Nacional:
   * 1 - Não Optante;
   * 2 - Optante - Microempreendedor Individual (MEI);
   * 3 - Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP);
   */
  opSimpNac: TSOpSimpNac;
  /**
   * Opção para que o contribuinte optante pelo Simples Nacional ME/EPP (opSimpNac = 3) possa indicar, ao emitir o documento fiscal, em qual regime de apuração os tributos federais e municipal estão inseridos, caso tenha ultrapassado algum sublimite ou limite definido para o Simples Nacional.
   * 1 – Regime de apuração dos tributos federais e municipal pelo SN;
   * 2 – Regime de apuração dos tributos federais pelo SN e ISSQN  por fora do SN conforme respectiva legislação municipal do tributo;
   * 3 – Regime de apuração dos tributos federais e municipal por fora do SN conforme respectivas legislações federal e municipal de cada tributo;
   */
  regApTribSN?: TSRegimeApuracaoSimpNac | undefined;
  /**
   * Tipos de Regimes Especiais de Tributação:
   * 0 - Nenhum;
   * 1 - Ato Cooperado (Cooperativa);
   * 2 - Estimativa;
   * 3 - Microempresa Municipal;
   * 4 - Notário ou Registrador;
   * 5 - Profissional Autônomo;
   * 6 - Sociedade de Profissionais;
   * 9 - Outros;
   */
  regEspTrib: TSRegEspTrib;
};

export type TCServ = {
  /** Grupo de informações relativas ao local da prestação do serviço */
  locPrest: TCLocPrest;
  /** Grupo de informações relativas ao código do serviço prestado */
  cServ: TCCServ;
  /** Grupo de informações relativas à exportação/importação de serviço prestado */
  comExt?: TCComExterior | undefined;
  /** Grupo de informações do DPS relativas à serviço de obra */
  obra?: TCInfoObra | undefined;
  /** Grupo de informações do DPS relativas à Evento */
  atvEvento?: TCAtvEvento | undefined;
  /** Grupo de informações complementares disponível para todos os serviços prestados */
  infoCompl?: TCInfoCompl | undefined;
};

export type TCSubstituicao = {
  /** Chave de acesso da NFS-e a ser substituída */
  chSubstda: TSChaveNFSe;
  /**
   * Código de justificativa para substituição de NFS-e:
   * 01 - Desenquadramento de NFS-e do Simples Nacional;
   * 02 - Enquadramento de NFS-e no Simples Nacional;
   * 03 - Inclusão Retroativa de Imunidade/Isenção para NFS-e;
   * 04 - Exclusão Retroativa de Imunidade/Isenção para NFS-e;
   * 05 - Rejeição de NFS-e pelo tomador ou pelo intermediário se responsável pelo recolhimento do tributo;
   * 99 - Outros;
   */
  cMotivo: TSCodJustSubst;
  /** Descrição do motivo da substituição da NFS-e */
  xMotivo?: TSMotivo | undefined;
};

export type TCTribFederal = {
  /** Grupo de informações dos tributos PIS/COFINS */
  piscofins?: TCTribOutrosPisCofins | undefined;
  /** Valor monetário do CP(R$). */
  vRetCP?: TSDec15V2 | undefined;
  /** Valor monetário do IRRF (R$). */
  vRetIRRF?: TSDec15V2 | undefined;
  /** Valor monetário do CSLL (R$). */
  vRetCSLL?: TSDec15V2 | undefined;
};

export type TCTribMunicipal = {
  /**
   * Tributação do ISSQN sobre o serviço prestado:
   * 1 - Operação tributável;
   * 2 - Imunidade;
   * 3 - Exportação de serviço;
   * 4 - Não Incidência;
   */
  tribISSQN: TSTribISSQN;
  /** Código do país onde se verficou o resultado da prestação do serviço para o caso de Exportação de Serviço.(Tabela de Países ISO) */
  cPaisResult?: TSCodPaisISO | undefined;
  /**
   * Identificação da Imunidade do ISSQN – somente para o caso de Imunidade.
   * Tipos de Imunidades:
   * 0 - Imunidade (tipo não informado na nota de origem);
   * 1 - Patrimônio, renda ou serviços, uns dos outros (CF88, Art 150, VI, a);
   * 2 - Templos de qualquer culto (CF88, Art 150, VI, b);
   * 3 - Patrimônio, renda ou serviços dos partidos políticos, inclusive suas fundações, das entidades sindicais dos trabalhadores, das instituições de educação e de assistência social, sem fins lucrativos, atendidos os requisitos da lei (CF88, Art 150, VI, c);
   * 4 - Livros, jornais, periódicos e o papel destinado a sua impressão (CF88, Art 150, VI, d);
   * 5 - Fonogramas e videofonogramas musicais produzidos no Brasil contendo obras musicais ou literomusicais de autores brasileiros e/ou obras em geral interpretadas por artistas brasileiros bem como os suportes materiais ou arquivos digitais que os contenham, salvo na etapa de replicação industrial de mídias ópticas de leitura a laser.   (CF88, Art 150, VI, e);
   */
  tpImunidade?: TSTipoImunidadeISSQN | undefined;
  /** Informações para a suspensão da Exigibilidade do ISSQN */
  exigSusp?: TCExigSuspensa | undefined;
  /**
   * Tributação do ISSQN sobre o serviço prestado:
   * 1 - Operação tributável;
   * 2 - Exportação de serviço;
   * 3 - Não Incidência;
   * 4 - Imunidade;
   */
  BM?: TCBeneficioMunicipal | undefined;
  /**
   * Tipo de retencao do ISSQN:
   * 1 - Não Retido;
   * 2 - Retido pelo Tomador;
   * 3 - Retido pelo Intermediario;
   */
  tpRetISSQN: TSTipoRetISSQN;
  /**
   * Valor da alíquota (%) do serviço prestado relativo ao município sujeito ativo (município de incidência) do ISSQN.
   * Se o município de incidência pertence ao Sistema Nacional NFS-e a alíquota estará parametrizada e, portanto, será fornecida pelo sistema.
   * Se o município de incidência não pertence ao Sistema Nacional NFS-e a alíquota não estará parametrizada e, por isso, deverá ser fornecida pelo emitente.
   */
  pAliq?: TSDec1V2 | undefined;
};

export type TCTribOutrosPisCofins = {
  /**
   * Código de Situação Tributária do PIS/COFINS (CST):
   * 00 - Nenhum;
   * 01 - Operação Tributável com Alíquota Básica;
   * 02 - Operação Tributável com Alíquota Diferenciada;
   * 03 - Operação Tributável com Alíquota por Unidade de Medida de Produto;
   * 04 - Operação Tributável monofásica - Revenda a Alíquota Zero;
   * 05 - Operação Tributável por Substituição Tributária;
   * 06 - Operação Tributável a Alíquota Zero;
   * 07 - Operação Isenta da Contribuição;
   * 08 - Operação sem Incidência da Contribuição;
   * 09 - Operação com Suspensão da Contribuição;
   * 49 - Outras Operações de Saída;
   * 50 - Operação com Direito a Crédito – Vinculada Exclusivamente a Receita Tributada no Mercado Interno;
   * 51 - Operação com Direito a Crédito – Vinculada Exclusivamente a Receita Não-Tributada no Mercado Interno;
   * 52 - Operação com Direito a Crédito – Vinculada Exclusivamente a Receita de Exportação;
   * 53 - Operação com Direito a Crédito – Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno;
   * 54 - Operação com Direito a Crédito – Vinculada a Receitas Tributadas no Mercado Interno e de Exportação;
   * 55 - Operação com Direito a Crédito – Vinculada a Receitas Não Tributadas no Mercado Interno e de Exportação;
   * 56 - Operação com Direito a Crédito – Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno e de Exportação;
   * 60 - Crédito Presumido – Operação de Aquisição Vinculada Exclusivamente a Receita Tributada no Mercado Interno;
   * 61 - Crédito Presumido – Operação de Aquisição Vinculada Exclusivamente a Receita Não-Tributada no Mercado Interno;
   * 62 - Crédito Presumido – Operação de Aquisição Vinculada Exclusivamente a Receita de Exportação;
   * 63 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno;
   * 64 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Tributadas no Mercado Interno e de Exportação;
   * 65 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Não-Tributadas no Mercado Interno e de Exportação;
   * 66 - Crédito Presumido – Operação de Aquisição Vinculada a Receitas Tributadas e Não-Tributadas no Mercado Interno e de Exportação;
   * 67 - Crédito Presumido – Outras Operações;
   * 70 - Operação de Aquisição sem Direito a Crédito;
   * 71 - Operação de Aquisição com Isenção;
   * 72 - Operação de Aquisição com Suspensão;
   * 73 - Operação de Aquisição a Alíquota Zero;
   * 74 - Operação de Aquisição sem Incidência da Contribuição;
   * 75 - Operação de Aquisição por Substituição Tributária;
   * 98 - Outras Operações de Entrada;
   * 99 - Outras Operações;
   */
  CST: TSTipoCST;
  /** Valor da Base de Cálculo do PIS/COFINS, relativo à apuração própria (R$). */
  vBCPisCofins?: TSDec15V2 | undefined;
  /** Alíquota do PIS, relativa à apuração própria (%). */
  pAliqPis?: TSDec2V2 | undefined;
  /** Alíquota da COFINS, relativa à apuração própria (%). */
  pAliqCofins?: TSDec2V2 | undefined;
  /** Valor do débito de PIS apuração própria (R$). */
  vPis?: TSDec15V2 | undefined;
  /** Valor do débito de COFINS apuração própria (R$). */
  vCofins?: TSDec15V2 | undefined;
  /**
   * Tipo de retenção do PIS/COFINS:
   * 0 - PIS/COFINS/CSLL Não Retidos;
   * 1 - PIS/COFINS Retidos;
   * 2 - PIS/COFINS Não Retidos;
   * 3 - PIS/COFINS/CSLL Retidos;
   * 4 - PIS/COFINS Retidos, CSLL Não Retido;
   * 5 - PIS Retido, COFINS/CSLL Não Retido;
   * 6 - COFINS Retido, PIS/CSLL Não Retido;
   * 7 - PIS Não Retido, COFINS/CSLL Retidos;
   * 8 - PIS/COFINS Não Retidos, CSLL Retido;
   * 9 - COFINS Não Retido, PIS/CSLL Retidos;
   */
  tpRetPisCofins?: TSTipoRetPISCofins | undefined;
};

export type TCTribTotal = {
} & (({
    /** Valor monetário total aproximado dos tributos, em conformidade com o artigo 1o da Lei no 12.741/2012 */
    vTotTrib: TCTribTotalMonet;
  } & { pTotTrib?: never; indTotTrib?: never; pTotTribSN?: never })
  | ({
    /** Valor percentual total aproximado dos tributos, em conformidade com o artigo 1o da Lei no 12.741/2012 */
    pTotTrib: TCTribTotalPercent;
  } & { vTotTrib?: never; indTotTrib?: never; pTotTribSN?: never })
  | ({
    /**
     * Indicador de informação de valor total de tributos. Possui valor fixo igual a zero (indTotTrib=0).
     * Não informar nenhum valor estimado para os Tributos (Decreto 8.264/2014).
     * 0 - Não;
     */
    indTotTrib: TSTipoIndTotTrib;
  } & { vTotTrib?: never; pTotTrib?: never; pTotTribSN?: never })
  | ({
    /** Valor percentual aproximado do total dos tributos da alíquota do Simples Nacional (%) */
    pTotTribSN: TSDec2V2;
  } & { vTotTrib?: never; pTotTrib?: never; indTotTrib?: never }));

export type TCTribTotalMonet = {
  /** Valor monetário total aproximado dos tributos federais (R$). */
  vTotTribFed: TSDec15V2;
  /** Valor monetário total aproximado dos tributos estaduais (R$). */
  vTotTribEst: TSDec15V2;
  /** Valor monetário total aproximado dos tributos municipais (R$). */
  vTotTribMun: TSDec15V2;
};

export type TCTribTotalPercent = {
  /** Valor percentual total aproximado dos tributos federais (%). */
  pTotTribFed: TSDec3V2;
  /** Valor percentual total aproximado dos tributos estaduais (%). */
  pTotTribEst: TSDec3V2;
  /** Valor percentual total aproximado dos tributos municipais (%). */
  pTotTribMun: TSDec3V2;
};

export type TCVDescCondIncond = {
  /**
   * Valor monetário do desconto incondicionado (R$).
   * OBS1: Para os códigos de tributação nacional do subitem 99.03, vDescIncond = pCopropriedade x vDescIncondTot
   * OBS2: Para os códigos de tributação nacional do subitem 99.05 (condomínios), vDescIncond = ∑ vDesconto do tipo (tpDesconto) 1 - Desconto Incondicionado.
   */
  vDescIncond?: TSDec15V2 | undefined;
  /**
   * Valor monetário do desconto condicionado (R$).
   * OBS1: Para os códigos de tributação nacional do subitem 99.03, vDescCond = pCopropriedade x vDescCondTot
   * OBS2: Para os códigos de tributação nacional do subitem 99.05 (condomínios), vDescCond = ∑ vDesconto do tipo (tpDesconto) 2 - Desconto Condicionado.
   */
  vDescCond?: TSDec15V2 | undefined;
};

export type TCVServPrest = {
  /** Valor monetário recebido pelo intermediário do serviço (R$) */
  vReceb?: TSDec15V2 | undefined;
  /**
   * Valor monetário do serviço (R$).
   * OBS1: Para os códigos de tributação nacional do subitem 99.03 (locações e equiparados), vServ = pCopropriedade x vTotOper
   * OBS2: Para os códigos de tributação nacional do subitem 99.05 (condomínios), vServ = ∑ vCobranca.
   */
  vServ: TSDec15V2;
};

export type TCValoresNFSe = {
  /** Valor monetário (R$) do ajuste (dedução/redução) da base de cálculo (BC) do ISSQN. */
  vCalcAjusteBCISSQN?: TSDec15V2 | undefined;
  /**
   * Tipo Benefício Municipal (BM):
   * 1) Isenção;
   * 2) Redução da BC em 'ppBM' %;
   * 3) Redução da BC em R$ 'vInfoBM';
   * 4) Alíquota Diferenciada de 'aliqDifBM' %;
   */
  tpBM?: TBMISSQN | undefined;
  /** Valor monetário (R$) do percentual de redução da base de cálculo (BC) do ISSQN devido a um benefício municipal (BM). */
  vCalcBM?: TSDec15V2 | undefined;
  /**
   * Valor da Base de Cálculo do ISSQN (R$) = Valor do Serviço - Desconto Incondicionado - Ajustes (Deduções/Reduções) - Benefício Municipal
   * vBC = vServ - descIncond - (vAjusteBCISSQN + vCalcAjusteBCISSQN) - (vRedBCBM ou VCalcBM)
   */
  vBC?: TSDec15V2 | undefined;
  /** Alíquota aplicada sobre a base de cálculo para apuração do ISSQN. */
  pAliqAplic?: TSDec1V2 | undefined;
  /** Valor do ISSQN (R$) = Valor da Base de Cálculo x Alíquota ISSQN = vBC x pAliqAplic */
  vISSQN?: TSDec15V2 | undefined;
  /**
   * Valor total das retenções de tributos da NFS-e.
   * Valor total de retenções (R$) = Σ(vRetCP + vRetIRRF+ vRetCSLL + ISSQN*)
   */
  vTotalRet?: TSDec15V2 | undefined;
  /**
   * Valor líquido da NFS-e.
   * Valor líquido (R$) = Valor do serviço - Desconto condicionado - Desconto incondicionado - Valores retidos
   */
  vLiq: TSDec15V2;
};

export type TE101101 = {
  /** Descrição do Evento: Descrição do evento: "Cancelamento de NFS-e". */
  xDesc: TE101101_xDesc;
  /**
   * Código de justificativa de cancelamento:
   * 1 - Erro na Emissão;
   * 2 - Serviço não Prestado;
   * 9 - Outros;
   */
  cMotivo: TSCodJustCanc;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo: TSMotivo;
};

export type TE101103 = {
  /** Descrição do evento: "Solicitação de Análise Fiscal para Cancelamento de NFS-e" */
  xDesc: TE101103_xDesc;
  /**
   * Código do motivo da solicitação de análise fiscal para cancelamento de NFS-e:
   * 1 - Erro na Emissão;
   * 2 - Serviço não Prestado;
   * 9 - Outros;
   */
  cMotivo: TSCodJustAnaliseFiscalCanc;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo: TSMotivo;
};

export type TE105102 = {
  /** Descrição do Evento: Descrição do evento: "Cancelamento de NFS-e por Substituição". */
  xDesc: TE105102_xDesc;
  /**
   * Código de justificativa de cancelamento substituição:
   * 01 - Desenquadramento de NFS-e do Simples Nacional;
   * 02 - Enquadramento de NFS-e no Simples Nacional;
   * 03 - Inclusão Retroativa de Imunidade/Isenção para NFS-e;
   * 04 - Exclusão Retroativa de Imunidade/Isenção para NFS-e;
   * 05 - Rejeição de NFS-e pelo tomador ou pelo intermediário se responsável pelo recolhimento do tributo;
   * 99 - Outros;
   * Obtido do campo da DPS "DPS/infDPS/subst/cMotivo"
   */
  cMotivo: TSCodJustSubst;
  /**
   * Descrição para explicitar o motivo indicado neste evento.
   * Obtido do campo da DPS "DPS/infDPS/subst/xMotivo".
   */
  xMotivo?: TSMotivo | undefined;
  /** Chave de Acesso da NFS-e substituta */
  chSubstituta: TSChaveNFSe;
};

export type TE105104 = {
  /** Descrição do evento: "Cancelamento de NFS-e Deferido por Análise Fiscal" */
  xDesc: TE105104_xDesc;
  /** CPF do agente da administração tributária municipal que efetuou o deferimento da solicitação de análise fiscal para cancelamento de NFS-e. */
  CPFAgTrib: TSCPF;
  /** Número do processo administrativo municipal vinculado à solicitação de análise fiscal para cancelamento de NFS-e. */
  nProcAdm?: TSNumProcAdmAnaliseFiscalCanc | undefined;
  /**
   * Resposta da solicitação de análise fiscal para cancelamento de NFS-e:
   * 1 - Cancelamento de NFS-e Deferido.
   */
  cMotivo: TSCodJustAnaliseFiscalCancDef;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo: TSMotivo;
};

export type TE105105 = {
  /** Descrição do evento: "Cancelamento de NFS-e Indeferido por Análise Fiscal". */
  xDesc: TE105105_xDesc;
  /** CPF do agente da administração tributária municipal que efetuou o indeferimento da solicitação de análise fiscal para cancelamento de NFS-e. */
  CPFAgTrib: TSCPF;
  /** Número do processo administrativo municipal vinculado à solicitação de análise fiscal para cancelamento de NFS-e. */
  nProcAdm?: TSNumProcAdmAnaliseFiscalCanc | undefined;
  /**
   * Resposta da solicitação de análise fiscal para cancelamento de NFS-e:
   * 1 - Cancelamento de NFS-e Indeferido;
   * 2 - Cancelamento de NFS-e Indeferido Sem Análise de Mérito.
   */
  cMotivo: TSCodJustAnaliseFiscalCancIndef;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo: TSMotivo;
};

export type TE202201 = {
  /** Descrição do evento: "Manifestação de NFS-e - Confirmação do Prestador". */
  xDesc: TE202201_xDesc;
};

export type TE202205 = {
  /** Descrição do evento: "Manifestação de NFS-e - Rejeição do Prestador". */
  xDesc: TE202205_xDesc;
  /**
   * Motivo da Rejeição da NFS-e:
   * 1 - NFS-e em duplicidade;
   * 2 - NFS-e já emitida pelo tomador;
   * 3 - Não ocorrência do fato gerador;
   * 4 - Erro quanto a responsabilidade tributária;
   * 5 - Erro quanto ao valor do serviço, valor das deduções ou serviço prestado ou data do fato gerador;
   * 9 - Outros;
   */
  cMotivo: TSCodMotivoRejeicao;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo?: TSMotivo | undefined;
};

export type TE203202 = {
  /** Descrição do evento: "Manifestação de NFS-e - Confirmação do Tomador". */
  xDesc: TE203202_xDesc;
};

export type TE203206 = {
  /** Descrição do evento: "Manifestação de NFS-e - Rejeição do Tomador". */
  xDesc: TE203206_xDesc;
  /**
   * Motivo da Rejeição da NFS-e:
   * 1 - NFS-e em duplicidade;
   * 2 - NFS-e já emitida pelo tomador;
   * 3 - Não ocorrência do fato gerador;
   * 4 - Erro quanto a responsabilidade tributária;
   * 5 - Erro quanto ao valor do serviço, valor das deduções ou serviço prestado ou data do fato gerador;
   * 9 - Outros;
   */
  cMotivo: TSCodMotivoRejeicao;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo?: TSMotivo | undefined;
};

export type TE204203 = {
  /** Descrição do evento: "Manifestação de NFS-e - Confirmação do Intermediário". */
  xDesc: TE204203_xDesc;
};

export type TE204207 = {
  /** Descrição do evento: "Manifestação de NFS-e - Rejeição do Intermediário". */
  xDesc: TE204207_xDesc;
  /**
   * Motivo da Rejeição da NFS-e:
   * 1 - NFS-e em duplicidade;
   * 2 - NFS-e já emitida pelo tomador;
   * 3 - Não ocorrência do fato gerador;
   * 4 - Erro quanto a responsabilidade tributária;
   * 5 - Erro quanto ao valor do serviço, valor das deduções ou serviço prestado ou data do fato gerador;
   * 9 - Outros;
   */
  cMotivo: TSCodMotivoRejeicao;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo?: TSMotivo | undefined;
};

export type TE205204 = {
  /** Descrição do evento: "Manifestação de NFS-e - Confirmação Tácita". */
  xDesc: TE205204_xDesc;
};

export type TE205208 = {
  /** Descrição do evento: "Manifestação de NFS-e - Anulação da Rejeição". */
  xDesc: TE205208_xDesc;
  /** CPF do agente da administração tributária municipal que efetuou o anulação da manifestação de rejeição da NFS-e */
  CPFAgTrib: TSCPF;
  /** Referência ao "id" do Evento de Manifestação de NFS-e - Rejeição, que originou o presente evento de anulação */
  idEvManifRej: TSIdNumEvento;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo: TSMotivo;
};

export type TE305101 = {
  /** Descrição do evento: "Cancelamento de NFS-e por Ofício" */
  xDesc: TE305101_xDesc;
  /** CPF do agente da administração tributária municipal que efetuou o cancelamento por ofício de NFS-e */
  CPFAgTrib: TSCPF;
  /** Número do processo administrativo municipal vinculado ao cancelamento de NFS-e por ofício */
  nProcAdm: TSNumProcAdmAnaliseFiscalCanc;
  /** Descrição para explicitar o motivo do processo administrativo municipal indicado neste evento */
  xProcAdm: TSMotivo;
};

export type TE305102 = {
  /** Descrição do evento: "Bloqueio de NFS-e por Ofício". */
  xDesc: TE305102_xDesc;
  /** CPF do agente da administração tributária municipal que efetuou o bloqueio de NFS-e por ofício */
  CPFAgTrib: TSCPF;
  /**
   * Eventos que podem ser escolhidos pelo município emissor para serem rejeitados após emissão e vinculação do evento de bloqueio por ofício em uma NFS-e:
   * e101101 - Cancelamento de NFS-e;
   * e105102 - Cancelamento de NFS-e por Substituição;
   * e105104 - Cancelamento de NFS-e Deferido por Análise Fiscal;
   * e105105 - Cancelamento de NFS-e Indeferido por Análise Fiscal;
   * e305101 - Cancelamento de NFS-e por Ofício;
   */
  codEvento: TSCodigoEventoNFSe;
  /** Descrição para explicitar o motivo indicado neste evento */
  xMotivo: TSMotivo;
};

export type TE305103 = {
  /** Descrição do evento: "Desbloqueio de NFS-e por Ofício". */
  xDesc: TE305103_xDesc;
  /** CPF do agente da administração tributária municipal que efetuou o desbloqueio de NFS-e por ofício */
  CPFAgTrib: TSCPF;
  /** Referência ao "id" do "Bloqueio de ofício" que originou o presente evento de desbloqueio */
  idBloqOfic: TSIdNumEvento;
};

/** Elemento raiz `DPS`. */
export type DPS = TCDPS;
/** Elemento raiz `pedRegEvento`. */
export type pedRegEvento = TCPedRegEvt;
/** Elemento raiz `NFSe`. */
export type NFSe = TCNFSe;
/** Elemento raiz `evento`. */
export type evento = TCEvento;
