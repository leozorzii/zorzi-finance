import json

import pytest
from release_notes import (
    ROOT,
    ReleaseError,
    notes_for,
    project_versions,
    release_notes,
    version_from_tag,
)

CHANGELOG = """# Changelog

## [Não lançado]

- ainda não saiu

## [0.2.0] - 2027-01-10

### Adicionado

- metas

## [0.1.0] - 2026-12-27

- primeira

[0.1.0]: https://example.com
"""


def test_takes_only_the_section_of_the_version():
    assert notes_for(CHANGELOG, "0.2.0") == "### Adicionado\n\n- metas"
    assert notes_for(CHANGELOG, "0.1.0") == "- primeira"


@pytest.mark.parametrize("version", ["0.3.0", "0.1", "Não lançado"])
def test_missing_section(version):
    with pytest.raises(ReleaseError, match="não tem a seção"):
        notes_for(CHANGELOG, version)


def test_empty_section():
    with pytest.raises(ReleaseError, match="nenhum item"):
        notes_for("## [0.1.0] - 2026-12-27\n\n### Adicionado\n", "0.1.0")


@pytest.mark.parametrize("tag", ["0.1.0", "v0.1", "v0.1.0-rc1", "v0.1.0\n", "vx.y.z"])
def test_invalid_tag(tag):
    with pytest.raises(ReleaseError, match="Tag inválida"):
        version_from_tag(tag)


@pytest.mark.parametrize("wrong", ["backend", "frontend"])
def test_versions_must_match(tmp_path, wrong):
    versions = {"backend": "0.1.0", "frontend": "0.1.0"} | {wrong: "0.0.9"}
    (tmp_path / "backend").mkdir()
    (tmp_path / "frontend").mkdir()
    (tmp_path / "CHANGELOG.md").write_text(CHANGELOG, encoding="utf-8")
    (tmp_path / "backend/pyproject.toml").write_text(
        f'[project]\nversion = "{versions["backend"]}"\n', encoding="utf-8"
    )
    (tmp_path / "frontend/package.json").write_text(
        json.dumps({"version": versions["frontend"]}), encoding="utf-8"
    )
    with pytest.raises(ReleaseError, match=wrong):
        release_notes("v0.1.0", tmp_path)


def test_this_repository_is_consistent():
    """A versão dos dois projetos é uma só e já tem notas prontas."""
    (version,) = set(project_versions().values())
    assert release_notes(f"v{version}")
    lock = json.loads((ROOT / "frontend/package-lock.json").read_text(encoding="utf-8"))
    assert lock["version"] == lock["packages"][""]["version"] == version
