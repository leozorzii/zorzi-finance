"""Refeições e favoritos: gravação que aceita reenvio, exclusão, histórico e o pacote inicial.

**Reenviar sem duplicar nem atropelar** (spec 0104). O aparelho manda a refeição inteira, com
`device_id`, `device_seq` (contador do aparelho) e `base_version` (a versão que ele conhecia). De
cada aparelho, o que não passa do maior `device_seq` já confirmado é ignorado. Quem gravou por
último pode seguir gravando; os outros, só partindo da versão atual. Quem está atrás
recebe 409 com a versão guardada, e a pessoa escolhe qual fica. É o protocolo dos treinos.
"""

import threading
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from itertools import groupby

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.models import DeletedMeal, Meal, MealDeviceSeq, MealFavorite
from app.schemas.meal import FavoriteUpdate, FavoriteWrite, MealDay, MealWrite, RecentMeal
from app.services.text import normalize_text

# Gravar e excluir leem antes de escrever. O app roda com um worker só, então um lock do processo
# basta (como nos treinos).
write_lock = threading.Lock()

FIRST_DAY = date(2000, 1, 1)
# Um a mais do que a tela mostra: o aparelho ainda tira o que já aparece em "Ontem".
MAX_RECENT = 6
_CONTENT = ("day", "eaten_at", "text", "kcal", "protein_g")
_BY_TIME = (Meal.eaten_at, Meal.created_at, Meal.id)


class MealError(Exception):
    """Dado recusado. A mensagem é para a tela."""


class MealDeletedError(Exception):
    pass


class MealConflictError(Exception):
    def __init__(self, current: Meal) -> None:
        super().__init__("Esta refeição mudou em outro aparelho.")
        self.current = current


class FavoriteTakenError(Exception):
    def __init__(self) -> None:
        super().__init__("Já existe um favorito com esse nome.")


class FavoriteConflictError(Exception):
    def __init__(self, current: MealFavorite) -> None:
        super().__init__("Este favorito mudou em outro aparelho.")
        self.current = current


class FavoriteNotFoundError(Exception):
    def __init__(self) -> None:
        super().__init__("Favorito não encontrado.")


@dataclass
class Saved:
    meal: Meal
    created: bool


def save(session: Session, meal_id: uuid.UUID, data: MealWrite, *, today: date) -> Saved:
    """Cria ou substitui a refeição."""
    if not FIRST_DAY <= data.day <= today:
        raise MealError("A data não pode ser futura nem anterior a 2000.")
    with write_lock:
        if session.get(DeletedMeal, meal_id) is not None:
            raise MealDeletedError
        meal = session.get(Meal, meal_id, populate_existing=True)
        created = meal is None
        if meal is None:
            meal = Meal(id=meal_id, version=1)
            session.add(meal)
        else:
            seen = session.get(MealDeviceSeq, (meal_id, data.device_id))
            if seen is not None and data.device_seq <= seen.device_seq:  # repetido ou atrasado
                session.commit()
                return Saved(meal, created=False)
            if all(getattr(meal, field) == getattr(data, field) for field in _CONTENT):
                # Nada a mudar, mas está confirmado: um envio anterior deste aparelho não vale.
                _remember(session, meal_id, data)
                session.commit()
                return Saved(meal, created=False)
            if meal.device_id != data.device_id and data.base_version != meal.version:
                session.commit()
                raise MealConflictError(meal)
            meal.version += 1
        for field in (*_CONTENT, "device_id"):
            setattr(meal, field, getattr(data, field))
        if created:  # depois de preencher: o UPDATE grava a refeição antes
            _mark_favorite_used(session, data.text)
        _remember(session, meal_id, data)
        session.commit()
        return Saved(meal, created=created)


def _remember(session: Session, meal_id: uuid.UUID, data: MealWrite) -> None:
    session.flush()  # a refeição precisa existir antes (chave estrangeira)
    session.merge(
        MealDeviceSeq(meal_id=meal_id, device_id=data.device_id, device_seq=data.device_seq)
    )


def _mark_favorite_used(session: Session, text: str) -> None:
    query = update(MealFavorite).where(MealFavorite.text_key == normalize_text(text))
    session.execute(query.values(last_used_at=datetime.now(UTC)))


def delete(session: Session, meal_id: uuid.UUID) -> None:
    """Exclui e deixa a marca, mesmo para um id nunca visto (um envio pode estar a caminho)."""
    with write_lock:
        meal = session.get(Meal, meal_id)
        if meal is not None:
            session.delete(meal)
        if session.get(DeletedMeal, meal_id) is None:
            session.add(DeletedMeal(id=meal_id))
        session.commit()


def history(
    session: Session, *, before: date | None, limit: int
) -> tuple[list[MealDay], date | None]:
    """`limit` dias com refeições, do mais novo para o mais antigo. Um dia nunca vem cortado."""
    days_query = select(Meal.day).distinct().order_by(Meal.day.desc()).limit(limit + 1)
    if before is not None:
        days_query = days_query.where(Meal.day < before)
    found = list(session.scalars(days_query))
    days = found[:limit]
    query = select(Meal).where(Meal.day.in_(days)).order_by(Meal.day.desc(), *_BY_TIME)
    page = [
        MealDay(day=day, meals=list(meals))
        for day, meals in groupby(session.scalars(query), key=lambda meal: meal.day)
    ]
    return page, days[-1] if len(found) > limit else None


def meals_of(session: Session, day: date) -> list[Meal]:
    return list(session.scalars(select(Meal).where(Meal.day == day).order_by(*_BY_TIME)))


def recent(session: Session) -> list[RecentMeal]:
    """Os últimos textos distintos que não são favoritos, com os valores da última vez."""
    seen = set(session.scalars(select(MealFavorite.text_key)))
    query = select(Meal.text, Meal.kcal, Meal.protein_g).order_by(
        Meal.day.desc(), Meal.eaten_at.desc(), Meal.created_at.desc(), Meal.id
    )
    found: list[RecentMeal] = []
    # Em blocos: quase sempre as primeiras linhas bastam, e o histórico só cresce.
    with session.execute(query.execution_options(yield_per=100)) as rows:  # fecha o cursor
        for row in rows:
            key = normalize_text(row.text)
            if key in seen:
                continue
            seen.add(key)
            found.append(RecentMeal.model_validate(row))
            if len(found) == MAX_RECENT:
                break
    return found


def start_data(session: Session, today: date) -> dict:
    return {
        "today": today,
        "favorites": favorites(session),
        "recent": recent(session),
        "today_meals": meals_of(session, today),
        "yesterday_meals": meals_of(session, today - timedelta(days=1)),
    }


# --- favoritos -----------------------------------------------------------------------------------


def favorites(session: Session) -> list[MealFavorite]:
    """Os usados por último primeiro; os nunca usados no fim, por nome."""
    # `nulls_last`: sem isso, SQLite e Postgres colocam o vazio em pontas opostas.
    query = select(MealFavorite).order_by(
        MealFavorite.last_used_at.desc().nulls_last(), MealFavorite.text_key
    )
    return list(session.scalars(query.execution_options(populate_existing=True)))


def save_favorite(
    session: Session, data: FavoriteWrite, favorite: MealFavorite | None = None
) -> MealFavorite:
    """Cria ou substitui. Quem garante o nome único é o banco."""
    with write_lock:
        return _save_favorite(session, data, favorite)


def _save_favorite(
    session: Session, data: FavoriteWrite, favorite: MealFavorite | None
) -> MealFavorite:
    if favorite is None:
        favorite = MealFavorite()
        session.add(favorite)
    else:
        # Relê sob o lock: pode ter mudado ou sumido depois de lido.
        favorite = session.get(MealFavorite, favorite.id, populate_existing=True)
        if favorite is None:
            raise FavoriteNotFoundError
        same = (favorite.text, favorite.kcal, favorite.protein_g) == (
            data.text,
            data.kcal,
            data.protein_g,
        )
        if same:
            session.commit()
            return favorite
        if isinstance(data, FavoriteUpdate) and data.base_version != favorite.version:
            session.commit()
            raise FavoriteConflictError(favorite)
        favorite.version += 1
    favorite.text, favorite.kcal, favorite.protein_g = data.text, data.kcal, data.protein_g
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise FavoriteTakenError from None
    except StaleDataError:  # excluído por outro pedido depois de ter sido lido
        session.rollback()
        raise FavoriteNotFoundError from None
    return favorite


def delete_favorite(session: Session, favorite: MealFavorite) -> None:
    session.delete(favorite)
    session.commit()
