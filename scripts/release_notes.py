"""Confere uma versão e imprime as notas dela, tiradas do CHANGELOG.md.

    python scripts/release_notes.py v0.1.0

Falha se a tag, o changelog, o backend e o frontend não disserem a mesma versão: uma release
publicada com nota vazia ou número errado é difícil de desfazer.
"""

import json
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_TAG = re.compile(r"v(\d+\.\d+\.\d+)")


class ReleaseError(Exception):
    """Mensagem em pt-BR, pronta para mostrar."""


def version_from_tag(tag: str) -> str:
    match = _TAG.fullmatch(tag)
    if not match:
        raise ReleaseError(f"Tag inválida: {tag!r}. Use vMAIOR.MENOR.CORREÇÃO, como v0.2.0.")
    return match[1]


def notes_for(changelog: str, version: str) -> str:
    """O texto entre o título da versão e o próximo título (ou os links do rodapé)."""
    heading = rf"^## \[{re.escape(version)}\] - \d{{4}}-\d{{2}}-\d{{2}}[ \t]*\n"
    match = re.search(heading + r"(.*?)(?=^## |^\[[^\]\n]+\]: |\Z)", changelog, re.M | re.S)
    if not match:
        raise ReleaseError(f"O CHANGELOG.md não tem a seção `## [{version}] - AAAA-MM-DD`.")
    notes = match[1].strip()
    if not re.search(r"^- ", notes, re.M):
        raise ReleaseError(f"A seção {version} do CHANGELOG.md não tem nenhum item.")
    return notes


def project_versions(root: Path = ROOT) -> dict[str, str]:
    pyproject = tomllib.loads((root / "backend/pyproject.toml").read_text(encoding="utf-8"))
    package = json.loads((root / "frontend/package.json").read_text(encoding="utf-8"))
    return {
        "backend/pyproject.toml": pyproject["project"]["version"],
        "frontend/package.json": package["version"],
    }


def release_notes(tag: str, root: Path = ROOT) -> str:
    version = version_from_tag(tag)
    for file, found in project_versions(root).items():
        if found != version:
            raise ReleaseError(f"{file} está na versão {found}, mas a tag é {tag}.")
    return notes_for((root / "CHANGELOG.md").read_text(encoding="utf-8"), version)


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        notes = release_notes(sys.argv[1])
    except ReleaseError as error:
        print(f"::error::{error}", file=sys.stderr)
        return 1
    sys.stdout.reconfigure(encoding="utf-8")
    print(notes)
    return 0


if __name__ == "__main__":
    sys.exit(main())
