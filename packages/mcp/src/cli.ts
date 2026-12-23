#!/usr/bin/env node
/**
 * nfse-lite-mcp: servidor MCP da NFS-e Nacional, por stdio. Quem o inicia é o
 * cliente MCP (Claude, Cursor, VS Code...), com a configuração em variáveis de
 * ambiente:
 *
 *   NFSE_CERT_ARQUIVO   caminho do certificado A1 (.pfx ou .p12); sem ele, só as ferramentas locais respondem
 *   NFSE_CERT_SENHA     senha do certificado
 *   NFSE_AMBIENTE       producao (padrão) ou producaoRestrita
 *   NFSE_SIMULADOR_URL  endereço de um @nfse-lite/mock, no lugar da SEFIN e do ADN
 *   NFSE_SIMULADOR_CA   arquivo PEM com as AC do simulador (GET /__mock/ca)
 *
 * No stdout só saem mensagens do protocolo; o diagnóstico vai para o stderr.
 */
import { configuracao } from './configuracao.ts';
import { criarFerramentas, INSTRUCOES, type Configuracao } from './ferramentas.ts';
import { criarServidor, servir } from './protocolo.ts';
import { VERSAO } from './versao.ts';

const AJUDA = `nfse-lite-mcp ${VERSAO}: servidor MCP da NFS-e Nacional (só leitura), por stdio.

Configure no cliente MCP o comando "npx -y @nfse-lite/mcp" e, para as consultas
à SEFIN e ao ADN, as variáveis de ambiente:

  NFSE_CERT_ARQUIVO   caminho do certificado A1 (.pfx ou .p12)
  NFSE_CERT_SENHA     senha do certificado
  NFSE_AMBIENTE       producao (padrão) ou producaoRestrita

Sem certificado, respondem as ferramentas locais: explicar_erro, exige_ibscbs,
montar_dps e situacao. Documentação: https://nfse.jabg.com.br/ferramentas/mcp/
`;

const log = (mensagem: string) => process.stderr.write(`nfse-lite-mcp: ${mensagem}\n`);

async function principal(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--version') || args.includes('--versao')) {
    process.stdout.write(`${VERSAO}\n`);
    return;
  }
  if (args.length) {
    // Qualquer outro argumento (inclusive --help) mostra a ajuda: o servidor não tem opções de linha de comando.
    process.stdout.write(AJUDA);
    if (!args.includes('--help') && !args.includes('--ajuda') && !args.includes('-h')) process.exitCode = 2;
    return;
  }
  let cfg: Configuracao;
  try {
    cfg = configuracao(process.env);
  } catch (e) {
    log((e as Error).message);
    process.exitCode = 2;
    return;
  }
  const ferramentas = criarFerramentas(cfg);
  const servidor = criarServidor({
    info: { name: 'nfse-lite', title: 'NFS-e Nacional (nfse-lite)', version: VERSAO },
    instrucoes: INSTRUCOES,
    ferramentas: ferramentas.lista,
    log,
  });
  log(`${VERSAO} no ar: ${cfg.simulador ? 'simulador' : cfg.ambiente}, ${cfg.certificado ? 'com' : 'sem'} certificado`);
  await servir(servidor, process.stdin, process.stdout, { log });
  ferramentas.fechar();
  // Se quem fechou foi a saída, a entrada ainda está aberta: solta, para o processo terminar.
  process.stdin.destroy();
}

process.on('uncaughtException', (e) => {
  log(`erro não tratado: ${e.stack ?? e.message}`);
  process.exit(1);
});
process.on('unhandledRejection', (e) => {
  log(`promessa rejeitada sem tratamento: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  process.exit(1);
});
for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.on(sinal, () => process.exit(0));

await principal();
