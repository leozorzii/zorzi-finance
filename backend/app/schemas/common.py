from decimal import Decimal
from typing import Annotated

from pydantic import PlainSerializer

# Dinheiro na API é sempre string decimal com 2 casas ("144.90"), nunca número JSON.
Money = Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str, when_used="json")]
