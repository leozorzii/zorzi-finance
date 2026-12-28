import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Category
from app.schemas.category import CategoryCreate, CategoryRead, CategoryUpdate
from app.services import categories as service

router = APIRouter(prefix="/categories", tags=["categories"])


def _get_category(session: Session, category_id: uuid.UUID) -> Category:
    category = session.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    return category


def _conflict(error: service.CategoryConflictError) -> HTTPException:
    return HTTPException(status_code=409, detail=str(error))


@router.get("", response_model=list[CategoryRead])
def list_categories(session: Session = Depends(get_session)) -> list[Category]:
    return list(session.scalars(select(Category).order_by(Category.name_key, Category.name)))


@router.post("", response_model=CategoryRead, status_code=status.HTTP_201_CREATED)
def create_category(data: CategoryCreate, session: Session = Depends(get_session)) -> Category:
    """Cria uma categoria de gasto."""
    try:
        return service.create_category(session, data.name, data.color)
    except service.CategoryConflictError as error:
        raise _conflict(error) from None


@router.patch("/{category_id}", response_model=CategoryRead)
def update_category(
    category_id: uuid.UUID, data: CategoryUpdate, session: Session = Depends(get_session)
) -> Category:
    category = _get_category(session, category_id)
    try:
        return service.update_category(session, category, data.name, data.color)
    except service.CategoryConflictError as error:
        raise _conflict(error) from None


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    try:
        service.delete_category(session, _get_category(session, category_id))
    except service.CategoryConflictError as error:
        raise _conflict(error) from None
