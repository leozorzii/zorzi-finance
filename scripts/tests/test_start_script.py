"""O `start.ps1` precisa manter juntos o que faz o limite de login valer por aparelho."""

from pathlib import Path

SCRIPT = (Path(__file__).parents[1] / "start.ps1").read_text(encoding="utf-8-sig")


def test_the_api_trusts_the_address_sent_by_the_front_proxy() -> None:
    assert "$env:TRUST_PROXY = 'true'" in SCRIPT
    assert "'--no-proxy-headers'" in SCRIPT


def test_the_api_only_listens_on_this_computer() -> None:
    # Com TRUST_PROXY, uma API aberta para a rede aceitaria o endereço que o cliente inventasse.
    assert "'--host'" not in SCRIPT
