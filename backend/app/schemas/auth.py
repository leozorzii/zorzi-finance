from pydantic import BaseModel, Field, field_validator

# Teto só para não processar entradas enormes; a regra de 15 a 128 vale ao definir a senha.
_PASSWORD = Field(max_length=1024)


class LoginInput(BaseModel):
    username: str = Field(max_length=64)
    password: str = _PASSWORD
    trusted_device: bool = False

    @field_validator("username")
    @classmethod
    def _storable(cls, value: str) -> str:
        """O Postgres recusa NUL em texto, e um surrogate solto não vira UTF-8: seria um 500."""
        if "\x00" in value or any("\ud800" <= char <= "\udfff" for char in value):
            raise ValueError("caractere inválido")
        return value


class PasswordChangeInput(BaseModel):
    current_password: str = _PASSWORD
    new_password: str = _PASSWORD


class UserRead(BaseModel):
    username: str
