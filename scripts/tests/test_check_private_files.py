import subprocess
from pathlib import Path

import pytest
from check_private_files import cpf_lines, is_valid_cpf, main, path_problem


def make_cpf(base: str = "123456789") -> str:
    """Calcula os dígitos aqui, para este arquivo não conter um CPF válido escrito."""
    digits = next(f"{base}{n:02}" for n in range(100) if is_valid_cpf(f"{base}{n:02}"))
    return f"{digits[:3]}.{digits[3:6]}.{digits[6:9]}-{digits[9:]}"


@pytest.mark.parametrize(
    "path",
    [
        "backend/tests/fixtures/nubank_card_sample.csv",
        ".env.example",
        "backend/.env.example",
        "backend/app/seed.py",
        "backend/app/models/data.py",
        "frontend/src/lib/data/format.ts",
    ],
)
def test_allows_project_files(path):
    assert path_problem(path) is None


@pytest.mark.parametrize(
    "path",
    [
        "data/finance.db",
        "data/leia.md",
        "Data/extrato.txt",
        "extrato.csv",
        "docs/fatura.CSV",
        "backend/tests/fixtures/real/extrato.csv",
        "backend/tests/fixtures/fatura.pdf",
        "backend/demo.db",
        ".env",
        "backend/.env.local",
        "backend/seed.json",
        "chave.pem",
    ],
)
def test_blocks_private_files(path):
    assert path_problem(path)


def test_cpf_check_digits():
    # Exemplo da conta: 111.444.777 tem os dígitos 3 e 5.
    assert is_valid_cpf("111444777" + "35")
    assert not is_valid_cpf("111444777" + "36")
    assert not is_valid_cpf("1" * 11)


def test_finds_only_valid_unmasked_cpf():
    text = f"ok\nPix de FULANO {make_cpf()}\n•••.456.789-••\n123.456.789-00\n"
    assert cpf_lines(text) == [2]


@pytest.fixture
def repo(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    def git(*args):
        identity = [
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.com",
            "-c",
            "commit.gpgsign=false",
        ]
        subprocess.run(["git", *identity, *args], check=True, capture_output=True)

    def commit(files):
        for name, content in files.items():
            path = tmp_path / name
            if content is None:
                path.unlink()
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(content, encoding="utf-8")
        git("add", "-A")
        git("commit", "-m", "x")

    git("init", "-b", "main")
    commit({"README.md": "oi"})
    git("tag", "base")
    return commit


def test_clean_repository_passes(repo):
    repo({"backend/tests/fixtures/a.csv": "date,title,amount\n"})
    assert main(["--range", "base..HEAD"]) == 0


def test_file_deleted_later_is_still_caught_by_the_range(repo, capsys):
    repo({"extrato.csv": "segredo"})
    repo({"extrato.csv": None})
    assert main([]) == 0
    assert main(["--range", "base..HEAD"]) == 1
    output = capsys.readouterr().out
    assert "extrato.csv" in output
    assert "segredo" not in output


def test_cpf_is_reported_without_being_printed(repo, capsys):
    cpf = make_cpf()
    repo({"docs/ação.md": f"linha\n{cpf}\n"})
    assert main([]) == 1
    output = capsys.readouterr().out
    assert "docs/ação.md:2" in output
    assert cpf not in output


@pytest.mark.parametrize(
    "suffix", [".db", ".dump", ".db-wal", ".db-shm", ".db-journal", ".sqlite3-wal"]
)
@pytest.mark.parametrize("folder", ["data/backups/", "backend/", ""])
def test_backup_files_are_ignored_and_blocked(folder, suffix):
    """Os backups e os auxiliares do SQLite têm dados reais."""
    path = f"{folder}zorzi-20261227-120000{suffix}"
    root = Path(__file__).resolve().parents[2]

    ignored = subprocess.run(["git", "check-ignore", "-q", "--no-index", path], cwd=root)

    assert ignored.returncode == 0
    assert path_problem(path)
