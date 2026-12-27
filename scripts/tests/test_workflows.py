"""Garantias dos workflows que o actionlint não confere."""

import re
from pathlib import Path

import pytest
import yaml

WORKFLOWS = sorted((Path(__file__).resolve().parents[2] / ".github/workflows").glob("*.yml"))


def load(path):
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def unlisted_jobs(jobs):
    return set(jobs) - {"ci-success"} - set(jobs["ci-success"]["needs"])


def test_ci_success_waits_for_every_job():
    jobs = load(next(path for path in WORKFLOWS if path.name == "ci.yml"))["jobs"]
    assert unlisted_jobs(jobs) == set(), "job fora do needs do ci-success não bloqueia o merge"
    assert jobs["ci-success"]["if"] == "always()"
    # Contraprova: a verificação enxerga um job esquecido.
    assert unlisted_jobs({**jobs, "novo": {}}) == {"novo"}


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda path: path.name)
def test_actions_are_pinned_by_sha(path):
    text = path.read_text(encoding="utf-8")
    uses = re.findall(r"uses:\s*(\S+)", text)
    assert [action for action in uses if not re.search(r"@[0-9a-f]{40}$", action)] == []


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda path: path.name)
def test_workflow_declares_permissions_and_safe_trigger(path):
    workflow = load(path)
    assert "permissions" in workflow
    # O YAML lê a chave `on` como True. pull_request_target daria segredos a código de fork.
    assert "pull_request_target" not in workflow[True]
