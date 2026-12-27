"""Confere, no seu computador, se uma planilha de plano anual pode ser importada.

    uv run python -m app.plan_check CAMINHO

Imprime só `OK` ou onde está o problema (`F32`), nunca nomes, valores ou o caminho do arquivo: dá
para colar a saída numa issue pública. Não abre o banco e não grava nada.
"""

import sys
from pathlib import Path

from app.importers.annual_plan import AnnualPlanError, read_annual_plan


def main(arguments: list[str]) -> int:
    if len(arguments) != 1:
        print("Use: uv run python -m app.plan_check CAMINHO (entre aspas, se tiver espaços)")
        return 1
    try:
        read_annual_plan(Path(arguments[0]).read_bytes())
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
