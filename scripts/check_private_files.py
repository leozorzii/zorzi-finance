"""Barra dados reais no repositório: ele é público, e o app lida com extratos bancários.

    python scripts/check_private_files.py                     # os arquivos versionados hoje
    python scripts/check_private_files.py --range main..HEAD  # e também cada commit do intervalo

O intervalo importa porque o merge preserva os commits: um CSV adicionado num commit e apagado no
seguinte não aparece no resultado final, mas continua público no histórico.

As mensagens citam só o caminho e a linha, nunca o conteúdo, porque o log do CI também é público.
"""

import argparse
import re
import subprocess
import sys
from collections.abc import Iterable
from pathlib import PurePosixPath

FIXTURES = PurePosixPath("backend/tests/fixtures")
# Extratos, planilhas, bancos e chaves.
PRIVATE_SUFFIXES = {
    ".csv", ".xls", ".xlsx", ".xlsm", ".ofx", ".pdf",
    ".db", ".sqlite", ".sqlite3", ".dump",
    ".pem", ".key", ".p12", ".pfx",
}  # fmt: skip
# Arquivos que o SQLite deixa ao lado do banco (finance.db-wal): também têm dados.
SQLITE_LEFTOVERS = ("-journal", "-wal", "-shm")
_CPF = re.compile(r"(?<![\d.])(\d{3})\.(\d{3})\.(\d{3})-(\d{2})(?!\d)")


def path_problem(path: str) -> str | None:
    """Por que este caminho não pode ser versionado, ou None se pode."""
    file = PurePosixPath(path)
    name = file.name.lower()
    if file.parts[0].lower() == "data":
        return "a pasta data/ guarda os dados reais"
    if name == "seed.json":
        return "seed.json guarda nomes e metas pessoais"
    if (name == ".env" or name.startswith(".env.")) and name != ".env.example":
        return "arquivos .env guardam senhas; versione só o .env.example"
    suffix = file.suffix.lower()
    if suffix.endswith(SQLITE_LEFTOVERS):
        return "arquivos auxiliares do SQLite têm dados do banco"
    if suffix in PRIVATE_SUFFIXES and not (suffix == ".csv" and file.parent == FIXTURES):
        return f"arquivos {suffix} podem ter dados reais; CSV só em {FIXTURES}/, anonimizado"
    return None


def is_valid_cpf(digits: str) -> bool:
    """Confere os dígitos verificadores. Repetidos (111...) passam na conta, mas não existem."""
    if len(digits) != 11 or len(set(digits)) == 1:
        return False
    for size in (9, 10):
        total = sum(int(d) * w for d, w in zip(digits[:size], range(size + 1, 1, -1), strict=True))
        if total * 10 % 11 % 10 != int(digits[size]):
            return False
    return True


def cpf_lines(text: str) -> list[int]:
    """Linhas com um CPF válido. CPF mascarado ou inventado (dígito errado) não conta."""
    return [
        number
        for number, line in enumerate(text.splitlines(), start=1)
        if any(is_valid_cpf("".join(match)) for match in _CPF.findall(line))
    ]


def _git(*args: str) -> bytes:
    return subprocess.run(["git", *args], check=True, capture_output=True).stdout


def _paths(output: bytes) -> list[str]:
    return [path for path in output.decode("utf-8").split("\0") if path]


def _content_problems(revision: str, paths: Iterable[str], label: str) -> list[str]:
    problems = []
    for path in paths:
        content = _git("show", f"{revision}:{path}")
        if b"\0" in content:  # binário
            continue
        for line in cpf_lines(content.decode("utf-8", errors="replace")):
            problems.append(f"{label}{path}:{line}: há um CPF válido")
    return problems


def check_revision(revision: str) -> list[str]:
    """Todos os arquivos de um commit."""
    paths = _paths(_git("ls-tree", "-r", "-z", "--name-only", revision))
    problems = [f"{path}: {reason}" for path in paths if (reason := path_problem(path))]
    # Um grep só acha os candidatos; abrir arquivo por arquivo seria lento.
    grep = subprocess.run(
        ["git", "grep", "-lzIE", r"[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}", revision],
        capture_output=True,
    )
    if grep.returncode > 1:
        raise RuntimeError("git grep falhou")
    candidates = [path.removeprefix(f"{revision}:") for path in _paths(grep.stdout)]
    return problems + _content_problems(revision, candidates, "")


def check_range(commits: str) -> list[str]:
    """O que cada commit do intervalo adicionou ou mudou, mesmo que outro tenha apagado depois."""
    problems = []
    for commit in _git("rev-list", "--no-merges", commits).decode().split():
        changed = _paths(
            _git("diff-tree", "--root", "--no-commit-id", "-r", "-z", "--name-only",
                 "--diff-filter=d", commit)
        )  # fmt: skip
        label = f"commit {commit[:7]}: "
        problems += [f"{label}{path}: {why}" for path in changed if (why := path_problem(path))]
        problems += _content_problems(commit, changed, label)
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--range", help="intervalo de commits, por exemplo origin/main..HEAD")
    args = parser.parse_args(argv)

    problems = check_revision("HEAD")
    if args.range:
        problems += check_range(args.range)
    for problem in problems:
        print(f"::error::{problem}")
    if problems:
        print("Se o dado for real, apagar num commit novo não basta: veja SECURITY.md.")
        return 1
    print("Nenhum arquivo privado encontrado.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
