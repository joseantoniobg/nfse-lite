import { readFileSync } from 'node:fs';
import type { Ambiente, Configuracao } from './ferramentas.ts';

/** Lê a configuração do ambiente. Lança com a mensagem pronta para o stderr. */
export function configuracao(env: NodeJS.ProcessEnv): Configuracao {
  const ambiente = env.NFSE_AMBIENTE || 'producao';
  if (ambiente !== 'producao' && ambiente !== 'producaoRestrita') throw new Error('NFSE_AMBIENTE deve ser producao ou producaoRestrita');
  const cfg: Configuracao = { ambiente: ambiente as Ambiente };
  const arquivo = env.NFSE_CERT_ARQUIVO;
  const senha = env.NFSE_CERT_SENHA;
  if (arquivo) {
    if (senha === undefined) throw new Error('NFSE_CERT_ARQUIVO está definida, mas falta NFSE_CERT_SENHA');
    cfg.certificado = { arquivo, senha };
  } else if (senha) {
    throw new Error('NFSE_CERT_SENHA está definida, mas falta NFSE_CERT_ARQUIVO');
  }
  const url = env.NFSE_SIMULADOR_URL;
  if (url) {
    if (!/^https:\/\/[^\s/]+/.test(url)) throw new Error('NFSE_SIMULADOR_URL deve ser um endereço https://');
    if (!env.NFSE_SIMULADOR_CA) throw new Error('NFSE_SIMULADOR_URL exige NFSE_SIMULADOR_CA (arquivo PEM com as AC do simulador)');
    let ca: string;
    try {
      ca = readFileSync(env.NFSE_SIMULADOR_CA, 'utf8');
    } catch (e) {
      throw new Error(`não foi possível ler NFSE_SIMULADOR_CA (${(e as NodeJS.ErrnoException).code ?? 'erro'})`);
    }
    // O simulador nunca recebe pedido marcado como produção.
    cfg.ambiente = 'producaoRestrita';
    cfg.simulador = { url, ca };
  } else if (env.NFSE_SIMULADOR_CA) {
    throw new Error('NFSE_SIMULADOR_CA está definida, mas falta NFSE_SIMULADOR_URL');
  }
  return cfg;
}
