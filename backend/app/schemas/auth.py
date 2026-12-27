from pydantic import BaseModel, Field

# Teto só para não processar entradas enormes; a regra de 15 a 128 vale ao definir a senha.
_PASSWORD = Field(max_length=1024)


class LoginInput(BaseModel):
    username: str = Field(max_length=64)
    password: str = _PASSWORD


class PasswordChangeInput(BaseModel):
    current_password: str = _PASSWORD
    new_password: str = _PASSWORD


class UserRead(BaseModel):
    username: str
