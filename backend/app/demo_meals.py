"""Refeições fictícias do modo demo: alguns favoritos e três semanas registradas.

Os ids saem do dia e do horário, e o conteúdo também (nunca da distância até hoje): carregar de
novo, mesmo em outro dia, não duplica nem muda nada. O que foi corrigido ou excluído na tela fica
como está.
"""

import uuid
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import MealFavorite
from app.schemas.meal import FavoriteWrite, MealWrite
from app.services import meals

_NAMESPACE = uuid.UUID("5b0f3c1a-0d4e-4f55-9a57-1de3c0de0104")
DAYS = 21

# (texto, kcal, proteína)
_FAVORITES = (
    ("Café com leite e pão", 320, "12"),
    ("Iogurte com banana", 210, "9"),
    ("Marmita de frango", 650, "45"),
)
_BREAKFAST = (_FAVORITES[0], ("Tapioca com queijo", 300, "14"), ("Café puro", 0, "0"))
_LUNCH = (
    ("Arroz, feijão e frango", 680, "42"),
    _FAVORITES[2],
    ("Salada com atum", 390, "30"),
    ("Macarrão com carne moída", None, None),
)
_DINNER = (("Omelete", 340, "24"), _FAVORITES[1], ("Sopa de legumes", None, None))
# horário -> opções, que se alternam conforme o dia
_SLOTS = (("07:10", _BREAKFAST), ("12:35", _LUNCH), ("19:45", _DINNER))


# O "aparelho" que registrou as refeições inventadas.
_DEMO_DEVICE = uuid.UUID("00000000-0000-4000-8000-00000000de30")


def load_meals(session: Session, today: date) -> None:
    # Só num banco sem nenhum favorito: o que a pessoa montou na demo não é refeito.
    if not session.scalar(select(MealFavorite.id).limit(1)):
        for text, kcal, protein in _FAVORITES:
            meals.save_favorite(session, FavoriteWrite(text=text, kcal=kcal, protein_g=protein))

    for day in (today - timedelta(days=back) for back in range(DAYS, 0, -1)):
        for position, (eaten_at, options) in enumerate(_SLOTS):
            text, kcal, protein = options[(day.toordinal() + position) % len(options)]
            data = MealWrite(
                day=day,
                eaten_at=eaten_at,
                text=text,
                kcal=kcal,
                protein_g=protein,
                base_version=0,
                device_id=_DEMO_DEVICE,
                device_seq=1,
            )
            meal_id = uuid.uuid5(_NAMESPACE, f"{day.isoformat()} {eaten_at}")
            try:
                meals.save(session, meal_id, data, today=today)
            except meals.MealConflictError, meals.MealDeletedError:
                pass
