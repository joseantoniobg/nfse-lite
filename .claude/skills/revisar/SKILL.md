---
name: revisar
description: Fluxo de validação do nfse-lite antes de abrir (ou atualizar) um PR. Roda o pnpm verificar (typecheck, código gerado em dia, testes, gates de dependência, tamanho e privacidade) e então duas revisões do Codex CLI em sandbox somente leitura, uma de correção (revisao.md) e uma de segurança (seguranca.md), sobre o commit numa cópia separada; tria os achados (corrigido, recusado com motivo, anotado), faz no máximo duas rodadas e registra o resultado no PR. Use sempre que um conjunto de mudanças do nfse-lite estiver pronto para PR, ou quando o usuário pedir "revisar", "validar", "passa no Codex" ou "/revisar".
---

# revisar

Validação de um conjunto de mudanças do nfse-lite, do checklist local ao PR. Mesma estrutura da revisão cruzada da Plataforma Assentin, com só o Codex como revisor.

## 1. Checklist local

```bash
pnpm verificar
```

Ele precisa sair limpo. Os gates (`scripts/gates.ts`) cobrem três coisas:

- zero dependências de runtime;
- orçamento de tamanho;
- valores do `.env.local` e do certificado em arquivo versionável.

Bloqueio de privacidade nunca é "anotado": o dado sai do arquivo. Se já foi commitado, avise o usuário, porque o histórico vai precisar de limpeza antes de o repositório ficar público.

Se a mudança tocou na emissão, na assinatura ou no cliente SEFIN, rode também o E2E local na produção restrita e cite o resultado no PR:

```bash
node scripts/spike-emitir.ts --enviar --ciclo   # e --nacional
```

## 2. Commit

Faça o commit na branch da mudança antes das revisões. A revisão roda numa cópia (`git worktree`) do commit, então o repositório fica livre enquanto isso.

## 3. Revisões do Codex (em segundo plano, juntas)

Escreva o contexto num arquivo do scratchpad: o que a mudança faz e por quê, decisões tomadas e comportamentos da SEFIN observados. O rascunho do corpo do PR serve. Depois:

```bash
python3 -I .claude/skills/revisar/scripts/codex_review.py \
  --repo /Users/josegomes/projects/nfse-lite --commit <sha> --worktree \
  --contexto <scratchpad>/contexto.md \
  --out <scratchpad>/revisao-<slug>-r1.md

python3 -I .claude/skills/revisar/scripts/codex_review.py \
  --repo /Users/josegomes/projects/nfse-lite --commit <sha> --worktree \
  --template .claude/skills/revisar/seguranca.md \
  --contexto <scratchpad>/contexto.md \
  --out <scratchpad>/seguranca-<slug>-r1.md
```

- Para revisar vários commits de uma branch, use `--base origin/main` (sem `--worktree`), mas não mexa no repositório enquanto a revisão roda.
- As duas chamadas vão com `run_in_background`. Cada uma leva alguns minutos e consome a cota do plano ChatGPT do usuário.
- Para trocar de modelo, defina `CODEX_REVIEW_MODEL=<id>`.
- Códigos de saída:

  | Código | Significado |
  |---|---|
  | `0` | `VEREDITO: APROVADO` |
  | `10` | `MUDANÇAS NECESSÁRIAS` |
  | `2` | não rodou, ou não devolveu veredito (sem login, timeout de 15 min) |

  No código `2`, tente uma vez de novo. Se falhar outra vez, registre "Revisão Codex não executada: <motivo>" no PR.
- Os arquivos de revisão ficam no scratchpad, nunca no repositório.

## 4. Triagem

Leia cada achado e confira no código antes de decidir. Para cada um, uma decisão:

- **corrigido**;
- **recusado**, com motivo concreto que o usuário consiga conferir: o cenário não acontece porque…, a SEFIN real se comporta assim…, já está coberto em…;
- **anotado**: real, mas fora do escopo. Vira item no plano ou numa issue.

Não recuse por conveniência. Achado de segurança ALTA ou MÉDIA só fica anotado se o usuário concordar; na dúvida, corrija.

Achado que alega comportamento da SEFIN se confere na produção restrita, quando possível, não por suposição. O que se descobrir vai para o `AGENTS.md` (invariante 7) e para o simulador.

Depois de corrigir:

1. Rode `pnpm verificar` de novo.
2. Faça um novo commit.
3. Se algum achado ALTA ou MÉDIA foi corrigido, faça **uma segunda rodada** (`-r2.md`) só da revisão que o apontou.

No máximo duas rodadas. O que ainda divergir vai para o PR, não para uma terceira.

## 5. PR

O corpo do PR, em pt-BR, traz o resumo, a verificação (comandos, número de testes e E2E na produção restrita) e estas duas seções:

```markdown
## Revisão (Codex)
Rodadas: N · Correção: APROVADO · Segurança: APROVADO (ou MUDANÇAS NECESSÁRIAS, ou "não executada: <motivo>")

| Revisão | Severidade | Achado | Decisão |
|---------|------------|--------|---------|
| correção | MÉDIA | `arquivo.ts:42` — título | corrigido |
| segurança | BAIXA | `outro.ts:10` — título | anotado: motivo |

## Gates
zero dependências · caminho de emissão X KB gzip · runtime Y KB · privacidade ok
```

Sem achados, bastam a linha de rodadas e veredito e a linha dos gates.

Merge só com o usuário. Neste projeto ele decide cada merge; não há autorização permanente.
