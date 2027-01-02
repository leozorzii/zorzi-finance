"""Rotas de nutrição.

São funções `def` (rodam em threads), porque gravar e excluir esperam um lock. O 422 não devolve o
que foi enviado (o texto das refeições).
"""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.body_limit import limited_body_route
from app.core.database import get_session
from app.core.no_echo import NoEchoRoute
from app.models import MealFavorite
from app.schemas.meal import (
    FavoriteConflictRead,
    FavoriteRead,
    FavoriteUpdate,
    FavoriteWrite,
    MealConflictRead,
    MealPage,
    MealRead,
    MealWrite,
    StartData,
)
from app.services import meals as service
from app.services.clock import get_today

MAX_BODY_BYTES = 16 * 1024

router = APIRouter(
    prefix="/nutrition",
    tags=["nutrition"],
    route_class=limited_body_route(NoEchoRoute, MAX_BODY_BYTES, "Pedido grande demais."),
)


def _get_favorite(session: Session, favorite_id: uuid.UUID) -> MealFavorite:
    favorite = session.get(MealFavorite, favorite_id)
    if favorite is None:
        raise HTTPException(404, str(service.FavoriteNotFoundError()))
    return favorite


def _save_favorite(
    session: Session, data: FavoriteWrite, favorite: MealFavorite | None = None
) -> MealFavorite:
    try:
        return service.save_favorite(session, data, favorite)
    except service.FavoriteTakenError as error:
        raise HTTPException(409, str(error)) from None
    except service.FavoriteNotFoundError as error:
        raise HTTPException(404, str(error)) from None


@router.get("/start-data", response_model=StartData)
def start_data(today: date = Depends(get_today), session: Session = Depends(get_session)):
    return service.start_data(session, today)


@router.get("/meals", response_model=MealPage)
def list_meals(
    before: date | None = None,
    limit: Annotated[int, Query(ge=1, le=31)] = 14,
    session: Session = Depends(get_session),
):
    days, next_before = service.history(session, before=before, limit=limit)
    return {"days": days, "next_before": next_before}


@router.put(
    "/meals/{meal_id}",
    response_model=MealRead,
    responses={
        201: {"model": MealRead},
        409: {"model": MealConflictRead},
        410: {"description": "A refeição foi excluída"},
    },
)
def save_meal(
    meal_id: uuid.UUID,
    data: MealWrite,
    response: Response,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
):
    try:
        saved = service.save(session, meal_id, data, today=today)
    except service.MealDeletedError:
        raise HTTPException(410, "Esta refeição foi excluída.") from None
    except service.MealConflictError as error:
        current = MealRead.model_validate(error.current)
        body = MealConflictRead(detail=str(error), current=current)
        return JSONResponse(body.model_dump(mode="json"), status_code=409)
    except service.MealError as error:
        raise HTTPException(422, str(error)) from None
    if saved.created:
        response.status_code = status.HTTP_201_CREATED
    return saved.meal


@router.delete("/meals/{meal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meal(meal_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    service.delete(session, meal_id)


@router.get("/favorites", response_model=list[FavoriteRead])
def list_favorites(session: Session = Depends(get_session)):
    return service.favorites(session)


@router.post("/favorites", response_model=FavoriteRead, status_code=status.HTTP_201_CREATED)
def create_favorite(data: FavoriteWrite, session: Session = Depends(get_session)):
    return _save_favorite(session, data)


@router.put(
    "/favorites/{favorite_id}",
    response_model=FavoriteRead,
    responses={409: {"model": FavoriteConflictRead}},
)
def update_favorite(
    favorite_id: uuid.UUID, data: FavoriteUpdate, session: Session = Depends(get_session)
):
    try:
        return _save_favorite(session, data, _get_favorite(session, favorite_id))
    except service.FavoriteConflictError as error:
        current = FavoriteRead.model_validate(error.current)
        body = FavoriteConflictRead(detail=str(error), current=current)
        return JSONResponse(body.model_dump(mode="json"), status_code=409)


@router.delete("/favorites/{favorite_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_favorite(favorite_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    service.delete_favorite(session, _get_favorite(session, favorite_id))
