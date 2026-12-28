from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import AfterValidator, PlainSerializer

from app.services.clock import as_utc

# Dinheiro na API é sempre string decimal com 2 casas ("144.90"), nunca número JSON.
Money = Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str, when_used="json")]

# Data e hora na API sempre levam o fuso: sem ele, o navegador leria o horário como local.
UtcDateTime = Annotated[datetime, AfterValidator(as_utc)]
