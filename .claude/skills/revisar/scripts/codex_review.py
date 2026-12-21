#!/usr/bin/env python3
"""Roda o Codex CLI como revisor de uma mudança, em sandbox somente leitura.

Usa `codex exec` com o roteiro de ../revisao.md (ou ../seguranca.md), e não `codex review`,
porque `codex review` não aceita instruções próprias junto com
--uncommitted/--base/--commit. O escopo vai escrito no próprio roteiro.

Uso:
  python3 -I codex_review.py --repo <caminho do repositório> \
      (--uncommitted | --base <ref> | --commit <sha> [--worktree]) \
      [--contexto <arquivo.md> ...] [--template <roteiro.md>] \
      --out <arquivo de saída>

O contexto é o que motivou a mudança: o rascunho do PR, um trecho do plano, a
descrição do problema. Fica fora do repositório (scratchpad).

Com --commit e --worktree, a revisão roda numa cópia separada (git worktree)
do commit, removida no fim: o repositório principal pode mudar enquanto isso.

Códigos de saída:
  0  VEREDITO: APROVADO
  10 VEREDITO: MUDANÇAS NECESSÁRIAS
  2  o Codex não rodou ou não devolveu veredito (ver o arquivo de saída)
"""

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / 'revisao.md'
DEFAULT_TIMEOUT = 900  # segundos


def make_worktree(repo: Path, commit: str, label: str) -> tuple[Path, Path]:
    """Cópia separada (git worktree, HEAD destacado) no commit a revisar.

    O revisor lê a cópia, então o repositório principal pode seguir mudando
    (próxima história, novos commits) sem invalidar a revisão.
    """
    sha = subprocess.run(['git', '-C', str(repo), 'rev-parse', '--verify', f'{commit}^{{commit}}'],
                         capture_output=True, text=True)
    if sha.returncode != 0:
        raise RuntimeError(f'commit {commit!r} não encontrado: {sha.stderr.strip()}')
    base = Path(tempfile.mkdtemp(prefix=f'review-{label}-'))
    wt = base / repo.name
    add = subprocess.run(['git', '-C', str(repo), 'worktree', 'add', '--detach', str(wt), sha.stdout.strip()],
                         capture_output=True, text=True)
    if add.returncode != 0:
        shutil.rmtree(base, ignore_errors=True)
        raise RuntimeError(f'git worktree add falhou: {add.stderr.strip()}')
    return wt, base


def drop_worktree(repo: Path, wt: Path, base: Path) -> None:
    subprocess.run(['git', '-C', str(repo), 'worktree', 'remove', '--force', str(wt)], capture_output=True)
    shutil.rmtree(base, ignore_errors=True)
    subprocess.run(['git', '-C', str(repo), 'worktree', 'prune'], capture_output=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--repo', required=True)
    scope = parser.add_mutually_exclusive_group(required=True)
    scope.add_argument('--uncommitted', action='store_true')
    scope.add_argument('--base')
    scope.add_argument('--commit')
    scope.add_argument('--paths', nargs='+',
                       help='auditoria: revisa estes arquivos/pastas inteiros, não um diff')
    parser.add_argument('--contexto', action='append', default=[])
    parser.add_argument('--template', default=str(TEMPLATE),
                        help='roteiro do revisor (padrão: revisao.md; segurança: seguranca.md)')
    parser.add_argument('--out', required=True)
    parser.add_argument('--timeout', type=int, default=DEFAULT_TIMEOUT)
    parser.add_argument('--worktree', action='store_true',
                        help='com --commit: revisa uma cópia separada (git worktree) do commit')
    args = parser.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        out.unlink()  # -o só escreve no fim; arquivo velho não pode passar por resultado novo

    codex = shutil.which('codex')
    if not codex:
        out.write_text('ERRO: codex CLI não encontrado no PATH.\n')
        print(out.read_text(), end='')
        return 2

    repo = Path(args.repo).resolve()
    if not (repo / '.git').exists():
        out.write_text(f'ERRO: {repo} não é a raiz de um repositório git.\n')
        print(out.read_text(), end='')
        return 2
    if args.worktree and not args.commit:
        out.write_text('ERRO: --worktree só funciona com --commit.\n')
        print(out.read_text(), end='')
        return 2

    contextos = [str(Path(c).resolve()) for c in args.contexto]
    linhas = '\n'.join(f'  - `{c}`' for c in contextos) or '  - (nenhum: revise pela qualidade da mudança e pelas regras do AGENTS.md)'
    prompt = Path(args.template).read_text().replace('{{CONTEXTO}}', linhas)

    if args.uncommitted:
        scope = ('as mudanças não commitadas (staged, unstaged e arquivos novos não rastreados): '
                 'use `git status --short`, `git diff HEAD` e leia os arquivos novos inteiros')
    elif args.base:
        scope = (f'os commits desta branch desde `{args.base}`: '
                 f'use `git log --oneline {args.base}..HEAD` e `git diff {args.base}...HEAD`')
    elif args.paths:
        listed = ', '.join(f'`{p}`' for p in args.paths)
        scope = (f'por inteiro (auditoria, não um diff) os arquivos e pastas {listed}: '
                 'liste-os com `git ls-files`, leia os módulos e siga o fluxo de dados até as fronteiras '
                 '(certificado, assinatura, rede, entrada do usuário)')
    else:
        scope = f'o commit `{args.commit}`: use `git show {args.commit}`'
    prompt = prompt.replace('{{SCOPE}}', scope)

    target, wt_base = repo, None
    if args.worktree:
        try:
            target, wt_base = make_worktree(repo, args.commit, 'codex')
        except RuntimeError as exc:
            out.write_text(f'ERRO: {exc}\n')
            print(out.read_text(), end='')
            return 2
    try:
        return run_codex(args, out, codex, prompt, target)
    finally:
        if wt_base:
            drop_worktree(repo, target, wt_base)


def run_codex(args, out: Path, codex: str, prompt: str, repo: Path) -> int:
    cmd = [
        codex, 'exec',
        '--sandbox', 'read-only',
        '--ephemeral',
        '--color', 'never',
        '-C', str(repo),
        '-o', str(out),
    ]
    if os.environ.get('CODEX_REVIEW_MODEL'):
        cmd += ['-c', f'model="{os.environ["CODEX_REVIEW_MODEL"]}"']
    cmd.append('-')  # instruções pelo stdin

    try:
        proc = subprocess.run(
            cmd,
            cwd=repo,
            input=prompt,
            capture_output=True,
            text=True,
            timeout=args.timeout,
        )
    except subprocess.TimeoutExpired:
        out.write_text(f'ERRO: o Codex não terminou em {args.timeout}s.\n')
        print(out.read_text(), end='')
        return 2

    text = out.read_text() if out.exists() else ''
    if proc.returncode != 0 or not text.strip():
        text += f'\n\nERRO: codex saiu com código {proc.returncode}.\n--- stderr ---\n{proc.stderr[-4000:]}'
    out.write_text(text)
    print(text, end='' if text.endswith('\n') else '\n')

    verdicts = re.findall(r'VEREDITO:\s*(APROVADO|MUDANÇAS NECESSÁRIAS)', text)
    if not verdicts:
        return 2
    return 0 if verdicts[-1] == 'APROVADO' else 10


if __name__ == '__main__':
    sys.exit(main())
