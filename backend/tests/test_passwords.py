"""Hash de senha com scrypt: formato, custo, limites de tamanho e no máximo 2 ao mesmo tempo."""

import hashlib
import threading
import time

import pytest

from app.services import passwords
from tests.conftest import PRODUCTION_SCRYPT_N

PASSWORD = "uma frase secreta bem comprida"


def test_hash_stores_the_parameters_and_a_new_salt_each_time() -> None:
    first, second = passwords.hash_password(PASSWORD), passwords.hash_password(PASSWORD)

    scheme, n, r, p, salt, key = first.split("$")
    assert (scheme, int(n), r, p) == ("scrypt", passwords.SCRYPT_N, "8", "1")
    assert len(bytes.fromhex(salt)) == 16
    assert len(bytes.fromhex(key)) == 32
    assert first != second


def test_verify_accepts_only_the_right_password() -> None:
    encoded = passwords.hash_password(PASSWORD)

    assert passwords.verify_password(PASSWORD, encoded)
    assert not passwords.verify_password(PASSWORD + " ", encoded)


def test_verify_without_a_user_still_runs_one_scrypt(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []
    real = hashlib.scrypt
    monkeypatch.setattr(hashlib, "scrypt", lambda *a, **kw: calls.append(kw["n"]) or real(*a, **kw))

    assert not passwords.verify_password(PASSWORD, None)
    assert calls == [passwords.SCRYPT_N]


def test_production_cost_works_within_maxmem(monkeypatch: pytest.MonkeyPatch) -> None:
    assert PRODUCTION_SCRYPT_N == 2**17
    monkeypatch.setattr(passwords, "SCRYPT_N", PRODUCTION_SCRYPT_N)

    assert passwords.verify_password(PASSWORD, passwords.hash_password(PASSWORD))


@pytest.mark.parametrize("password", ["a" * 14, "a" * 129, ""])
def test_new_password_outside_the_length_limits_is_refused(password: str) -> None:
    with pytest.raises(passwords.InvalidPassword, match="entre 15 e 128"):
        passwords.check_new_password(password)


@pytest.mark.parametrize("password", ["a" * 15, "á " * 64, "🔑" * 15])
def test_new_password_has_no_composition_rule(password: str) -> None:
    passwords.check_new_password(password)


def test_at_most_two_scrypt_run_at_the_same_time(monkeypatch: pytest.MonkeyPatch) -> None:
    lock = threading.Lock()
    running, peak = 0, 0

    def slow_scrypt(*_args, **_kwargs):
        nonlocal running, peak
        with lock:
            running += 1
            peak = max(peak, running)
        time.sleep(0.05)
        with lock:
            running -= 1
        return b"0" * 32

    monkeypatch.setattr(hashlib, "scrypt", slow_scrypt)
    threads = [threading.Thread(target=passwords.hash_password, args=(PASSWORD,)) for _ in range(6)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert peak == 2
