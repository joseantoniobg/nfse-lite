/**
 * Confere os caminhos de campo das planilhas contra o leiaute gerado dos XSDs
 * e corrige só o que é inequívoco. As planilhas têm erros de digitação
 * ("totalTrib" por "totTrib") e saltos ("DPS/valores" sem "infDPS").
 */
import type { ParticleDef, SchemaDef } from '../../packages/core/src/schema/model.ts';

const RAIZES: Record<string, string> = {
  DPS: 'TCDPS',
  infDPS: 'TCInfDPS',
  pedRegEvento: 'TCPedRegEvt',
  infPedReg: 'TCInfPedReg',
  NFSe: 'TCNFSe',
  infNFSe: 'TCInfNFSe',
  evento: 'TCEvento',
  infEvento: 'TCInfEvento',
};
/** Filho que a planilha às vezes pula logo abaixo da raiz. */
const PULADO: Record<string, string> = { DPS: 'infDPS', pedRegEvento: 'infPedReg', NFSe: 'infNFSe', evento: 'infEvento' };

/** Nome do filho -> tipo (atributos, elementos e a assinatura). */
function filhos(s: SchemaDef, tipo: string): Map<string, string> {
  const m = new Map<string, string>();
  const c = s.c[tipo];
  if (!c) return m;
  for (const [n, t] of c.a ?? []) m.set(n, t);
  const andar = (p: ParticleDef) => {
    if (p[0] === 'e') m.set(p[1], p[2]);
    else if (p[0] === 'g') m.set('Signature', '');
    else p[3].forEach(andar);
  };
  if (c.c) andar(c.c);
  return m;
}

function distancia(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let ant = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, ant + (a[i - 1]!.toLowerCase() === b[j - 1]!.toLowerCase() ? 0 : 1));
      ant = t;
    }
  }
  return d[b.length]!;
}

function resolverEm(s: SchemaDef, partes: string[]): { partes: string[]; correcoes: string[] } | undefined {
  const [raiz, ...resto] = partes;
  let tipo = RAIZES[raiz!];
  if (!tipo || !s.c[tipo]) return undefined;
  const saida = [raiz!];
  const correcoes: string[] = [];
  for (let i = 0; i < resto.length; i++) {
    const nome = resto[i]!;
    const f = filhos(s, tipo);
    let t = f.get(nome);
    let usado = nome;
    if (t === undefined && i === 0 && PULADO[raiz!] && f.has(PULADO[raiz!]!)) {
      // "DPS/valores": insere o infDPS que a planilha pulou e tenta de novo.
      tipo = f.get(PULADO[raiz!]!)!;
      saida.push(PULADO[raiz!]!);
      correcoes.push(`+${PULADO[raiz!]}`);
      t = filhos(s, tipo).get(nome);
    }
    if (t === undefined) {
      // Erro de digitação: um único irmão a no máximo 2 letras de distância.
      const perto = [...filhos(s, tipo).keys()].filter((k) => distancia(k, nome) <= 2);
      if (perto.length !== 1) return undefined;
      usado = perto[0]!;
      t = filhos(s, tipo).get(usado)!;
      correcoes.push(`${nome}->${usado}`);
    }
    saida.push(usado);
    tipo = t;
  }
  return { partes: saida, correcoes };
}

/** Caminho conferido (e corrigido) num dos leiautes, ou undefined se não existir em nenhum. */
export function resolverCaminho(schemas: readonly SchemaDef[], caminho: string): { caminho: string; correcoes: string[] } | undefined {
  let melhor: { partes: string[]; correcoes: string[] } | undefined;
  for (const s of schemas) {
    const r = resolverEm(s, caminho.split('.'));
    if (r && (!melhor || r.correcoes.length < melhor.correcoes.length)) melhor = r;
  }
  return melhor && { caminho: melhor.partes.join('.'), correcoes: melhor.correcoes };
}
