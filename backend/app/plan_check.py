"""Confere, no seu computador, se uma planilha de plano anual pode ser importada.

    uv run python -m app.plan_check CAMINHO

Imprime só `OK` ou onde está o problema (`F32`), nunca nomes, valores ou o caminho do arquivo: dá
para colar a saída numa issue pública. Não abre o banco e não grava nada.
"""

import io
import sys
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from app.importers.annual_plan import MAX_FILE_BYTES, AnnualPlanError, read_annual_plan


def main(arguments: list[str]) -> int:
    if len(arguments) != 1:
        print("Use: uv run python -m app.plan_check CAMINHO (entre aspas, se tiver espaços)")
        return 1
    try:
        # Um byte além do limite basta para o leitor recusar, sem carregar um arquivo enorme.
        with Path(arguments[0]).open("rb") as file:
            content = file.read(MAX_FILE_BYTES + 1)
        # O openpyxl escreve alguns avisos direto na tela, e eles podem citar o conteúdo.
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            read_annual_plan(content)
    except AnnualPlanError as error:
        print(error)
        return 1
    except OSError:
        print("Não foi possível abrir o arquivo.")
        return 1
    except Exception as error:
        # O texto do erro poderia citar um valor; o tipo basta para investigar.
        print(f"Erro inesperado na leitura ({type(error).__name__}).")
        return 1
    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
