"""Os scripts PowerShell precisam ao menos ser lidos sem erro. Nenhum é executado aqui."""

import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPTS = sorted(Path(__file__).parents[1].glob("*.ps1"))
# O Windows PowerShell 5.1 é o que vem no Windows; o `pwsh` é o que existe nos outros sistemas.
POWERSHELL = shutil.which("powershell") or shutil.which("pwsh")
PARSE = """
$errors = $null
$parser = [System.Management.Automation.Language.Parser]
$parser::ParseFile($env:SCRIPT, [ref]$null, [ref]$errors) | Out-Null
$errors | ForEach-Object { "linha $($_.Extent.StartLineNumber): $($_.ErrorId)" }
"""


def test_there_are_scripts_to_check() -> None:
    assert {path.name for path in SCRIPTS} >= {"check.ps1", "schedule-backup.ps1", "start.ps1"}


def syntax_errors(path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setenv("SCRIPT", str(path))
    result = subprocess.run(
        [POWERSHELL, "-NoProfile", "-NonInteractive", "-Command", PARSE],
        capture_output=True,
        check=True,
    )
    return result.stdout.decode("ascii", errors="replace").strip()


needs_powershell = pytest.mark.skipif(POWERSHELL is None, reason="sem PowerShell neste computador")


@needs_powershell
@pytest.mark.parametrize("path", SCRIPTS, ids=lambda path: path.name)
def test_script_has_no_syntax_error(path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert syntax_errors(path, monkeypatch) == ""


@needs_powershell
def test_a_syntax_error_is_reported(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    broken = tmp_path / "broken.ps1"
    broken.write_text("if ($true) {", encoding="ascii")

    assert "linha 1" in syntax_errors(broken, monkeypatch)


@pytest.mark.parametrize("path", SCRIPTS, ids=lambda path: path.name)
def test_script_with_accents_starts_with_a_bom(path: Path) -> None:
    # Sem BOM, o Windows PowerShell 5.1 lê o arquivo como ANSI e estraga os acentos.
    content = path.read_bytes()

    assert content.isascii() or content.startswith(b"\xef\xbb\xbf")
