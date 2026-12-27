"""Confere o título e o nome da branch de um PR (regras em CONTRIBUTING.md).

Lê PR_TITLE e PR_BRANCH do ambiente: são textos de quem abriu o PR, e passá-los direto num comando
do workflow permitiria injetar shell.
"""

import os
import re
import sys

TYPES = ("feat", "fix", "docs", "refactor", "perf", "test", "build", "ci", "chore", "revert")
MAX_TITLE = 100

_TITLE = re.compile(rf"(?:{'|'.join(TYPES)})(?:\([a-z0-9-]+\))?!?: \S.*")
_BRANCH = re.compile(rf"(?:{'|'.join(TYPES)})/[a-z0-9]+(?:[.-][a-z0-9]+)*")


def title_problems(title: str) -> list[str]:
    problems = []
    if not _TITLE.fullmatch(title):
        problems.append(
            "O título precisa seguir `tipo(escopo opcional): assunto`. "
            f"Tipos: {', '.join(TYPES)}. Exemplo: feat(backend): importar extrato do Inter"
        )
    if title.endswith("."):
        problems.append("O título não leva ponto final.")
    if len(title) > MAX_TITLE:
        problems.append(f"O título tem {len(title)} caracteres; o máximo é {MAX_TITLE}.")
    return problems


def branch_problems(branch: str) -> list[str]:
    # O Dependabot escolhe o nome das próprias branches.
    if branch.startswith("dependabot/") or _BRANCH.fullmatch(branch):
        return []
    return [
        "A branch precisa ser `tipo/descricao-curta`, em minúsculas, sem acento e com hífens. "
        "Exemplo: feat/fixed-expenses"
    ]


def main() -> int:
    problems = title_problems(os.environ["PR_TITLE"]) + branch_problems(os.environ["PR_BRANCH"])
    for problem in problems:
        print(f"::error::{problem}")
    if not problems:
        print("Título e branch seguem a convenção.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
