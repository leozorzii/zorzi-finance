"""Senhas com scrypt (biblioteca padrão). Nada aqui toca o banco."""

import hashlib
import hmac
import secrets
import threading

# Custo do scrypt: com N=2^17 e r=8, cada senha gasta 128 MiB de memória. Só os testes o trocam;
# não vem de variável de ambiente de propósito, para ninguém enfraquecer a produção sem querer.
SCRYPT_N = 2**17
SCRYPT_R = 8
SCRYPT_P = 1
SALT_BYTES = 16
KEY_BYTES = 32

MIN_LENGTH = 15
MAX_LENGTH = 128

# Vários logins ao mesmo tempo esgotariam a memória: os demais esperam a vez.
_slots = threading.BoundedSemaphore(2)


class InvalidPassword(ValueError):
    """Senha nova fora das regras; a mensagem pode ir para o usuário."""


def check_new_password(password: str) -> None:
    """Só o tamanho: sem regra de composição, qualquer caractere vale."""
    if not MIN_LENGTH <= len(password) <= MAX_LENGTH:
        raise InvalidPassword(f"A senha precisa ter entre {MIN_LENGTH} e {MAX_LENGTH} caracteres.")


def _derive(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    with _slots:
        return hashlib.scrypt(
            password.encode("utf-8", "surrogatepass"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=KEY_BYTES,
            # O padrão do OpenSSL é 32 MiB. O uso é 128*r*n e mais um pouco: damos o dobro.
            maxmem=256 * r * n * p,
        )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(SALT_BYTES)
    key = _derive(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${key.hex()}"


def verify_password(password: str, encoded: str | None) -> bool:
    """`encoded=None` é usuário inexistente: calcula um scrypt de mesmo custo e responde não,
    para o tempo da resposta não revelar quais nomes existem."""
    if encoded is None:
        _derive(password, bytes(SALT_BYTES), SCRYPT_N, SCRYPT_R, SCRYPT_P)
        return False
    _scheme, n, r, p, salt, key = encoded.split("$")
    derived = _derive(password, bytes.fromhex(salt), int(n), int(r), int(p))
    return hmac.compare_digest(derived, bytes.fromhex(key))
