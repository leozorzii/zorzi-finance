import pytest
from check_pr import branch_problems, main, title_problems


@pytest.mark.parametrize(
    "title",
    [
        "feat: metas por categoria",
        "fix(frontend): texto de comparação do mês encerrado",
        "feat(backend)!: trocar o formato do CSV",
        "docs: README de portfólio",
        "chore(deps): bump vite from 8.4.0 to 8.5.0",
    ],
)
def test_accepts_conventional_titles(title):
    assert title_problems(title) == []


@pytest.mark.parametrize(
    "title",
    [
        "Núcleo N1-N5 e relatório CSV",
        "feat metas",
        "feat:metas",
        "feat: ",
        "Feat: metas",
        "feature: metas",
        "feat(Backend): metas",
        "feat: metas.",
        "feat: " + "a" * 100,
        "feat: metas\nfix: outra coisa",
    ],
)
def test_rejects_other_titles(title):
    assert title_problems(title)


@pytest.mark.parametrize(
    "branch",
    [
        "feat/goals",
        "ci/repo-checks",
        "chore/release-0.1.0",
        "dependabot/npm_and_yarn/frontend/vite-8",
    ],
)
def test_accepts_branches(branch):
    assert branch_problems(branch) == []


@pytest.mark.parametrize(
    "branch",
    ["main", "goals", "feat/", "feat/Metas", "feat/gastos_fixos", "arena/claude", "feat/ação"],
)
def test_rejects_branches(branch):
    assert branch_problems(branch)


def test_exit_code(monkeypatch):
    monkeypatch.setenv("PR_TITLE", "feat: metas")
    monkeypatch.setenv("PR_BRANCH", "feat/goals")
    assert main() == 0
    monkeypatch.setenv("PR_TITLE", "metas")
    assert main() == 1
