#!/usr/bin/env node
/**
 * nfse-lite-mock: sobe o simulador da SEFIN e do ADN.
 *
 *   nfse-lite-mock [--porta 8443] [--host 127.0.0.1] [--nome meu-host] [--ca nfse-lite-mock-ca.pem] [--ca-clientes ca.pem] [--sem-conferir-assinatura]
 *
 * Ferramenta de teste: sem --ca-clientes, qualquer certificado de cliente entra.
 * Não exponha fora da sua máquina ou da rede do CI.
 *
 * Grava no arquivo de --ca as AC do TLS e da assinatura das NFS-e e eventos (o
 * cliente confia nelas em `ca` e em `assinatura.raizes`; também
 * sai em GET /__mock/ca) e imprime o endereço. Controle: POST /__mock/falhar,
 * /__mock/rejeitar, /__mock/limpar; GET /__mock/estado.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { iniciarMock } from './servidor.ts';

const { values } = parseArgs({
  options: {
    porta: { type: 'string', default: '8443' },
    host: { type: 'string', default: '127.0.0.1' },
    nome: { type: 'string', multiple: true, default: [] },
    ca: { type: 'string', default: 'nfse-lite-mock-ca.pem' },
    'ca-clientes': { type: 'string' },
    'sem-conferir-assinatura': { type: 'boolean', default: false },
    ajuda: { type: 'boolean', short: 'h', default: false },
  },
});
if (values.ajuda) {
  console.log('nfse-lite-mock [--porta 8443] [--host 127.0.0.1] [--nome meu-host]... [--ca nfse-lite-mock-ca.pem] [--ca-clientes ca.pem] [--sem-conferir-assinatura]');
  process.exit(0);
}
const porta = Number(values.porta);
if (!Number.isInteger(porta) || porta < 0 || porta > 65535) {
  console.error(`porta inválida: ${values.porta}`);
  process.exit(2);
}

const caClientes = values['ca-clientes'] ? readFileSync(values['ca-clientes']) : undefined;
const mock = await iniciarMock({ porta, host: values.host, nomes: values.nome, ...(caClientes ? { caClientes } : {}), conferirAssinatura: !values['sem-conferir-assinatura'] });
const arquivoCa = resolve(values.ca);
writeFileSync(arquivoCa, mock.ca);
console.log(`nfse-lite-mock em ${mock.url}`);
console.log(`CA do servidor: ${arquivoCa}`);
if (!caClientes) console.log('Aviso: qualquer certificado de cliente é aceito (use --ca-clientes para restringir). Não exponha fora da máquina.');
for (const sinal of ['SIGINT', 'SIGTERM'] as const)
  process.once(sinal, () => {
    void mock.fechar().then(() => process.exit(0));
  });
