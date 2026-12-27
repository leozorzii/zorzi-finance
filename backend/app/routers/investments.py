import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_session
from app.models import Investment
from app.schemas.investment import (
    InvestmentInput,
    InvestmentSaved,
    InvestmentsRead,
    MovementInput,
    RefreshRead,
)
from app.services import cdi_rates
from app.services import investments as service
from app.services.clock import SAO_PAULO, get_today

router = APIRouter(prefix="/investments", tags=["investments"])


def get_fetcher() -> cdi_rates.Fetcher | None:
    """Quem busca as taxas; `None` com a busca desligada. Os testes trocam por um falso."""
    return cdi_rates.fetch_sgs if settings.cdi_fetch_enabled else None


def _get(session: Session, investment_id: uuid.UUID) -> Investment:
    investment = session.get(Investment, investment_id)
    if investment is None:
        raise HTTPException(status_code=404, detail="Caixinha não encontrada.")
    return investment


@router.get("", response_model=InvestmentsRead)
def list_investments(
    today: date = Depends(get_today), session: Session = Depends(get_session)
) -> InvestmentsRead:
    """Só lê o que está guardado: a tela abre mesmo com o Banco Central fora do ar."""
    return service.overview(session, today)


@router.post("/rates/refresh", response_model=RefreshRead)
def refresh_rates(
    today: date = Depends(get_today),
    fetch: cdi_rates.Fetcher | None = Depends(get_fetcher),
    session: Session = Depends(get_session),
) -> RefreshRead:
    """Busca no Banco Central só as datas que faltam."""
    outcome, message = "updated", None
    if fetch is None:
        outcome, message = "disabled", "A atualização automática das taxas está desligada."
    else:
        now = datetime.combine(today, datetime.now(SAO_PAULO).time())
        try:
            cdi_rates.refresh(
                session, fetch, since=service.rates_needed_since(session, today), now=now
            )
        except cdi_rates.RatesUnavailable:
            outcome = "unavailable"
            message = "Não foi possível consultar o Banco Central agora."
    last = cdi_rates.latest_rate(session, cdi_rates.DAILY)
    return RefreshRead(status=outcome, message=message, last_date=last.date if last else None)


@router.post("", response_model=InvestmentSaved, status_code=status.HTTP_201_CREATED)
def create_investment(
    data: InvestmentInput, session: Session = Depends(get_session)
) -> InvestmentSaved:
    investment = service.create(session, name=data.name, cdi_percent=data.cdi_percent)
    return InvestmentSaved(id=investment.id)


@router.put("/{investment_id}", response_model=InvestmentSaved)
def update_investment(
    investment_id: uuid.UUID, data: InvestmentInput, session: Session = Depends(get_session)
) -> InvestmentSaved:
    investment = _get(session, investment_id)
    service.update(session, investment, name=data.name, cdi_percent=data.cdi_percent)
    return InvestmentSaved(id=investment.id)


@router.delete("/{investment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_investment(investment_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    service.delete(session, _get(session, investment_id))


@router.post(
    "/{investment_id}/movements",
    response_model=InvestmentSaved,
    status_code=status.HTTP_201_CREATED,
)
def add_movement(
    investment_id: uuid.UUID,
    data: MovementInput,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> InvestmentSaved:
    investment = _get(session, investment_id)
    try:
        movement = service.add_movement(
            session,
            investment,
            kind=data.kind,
            transaction_id=data.transaction_id,
            day=data.date,
            amount=data.amount,
            closes_all=data.closes_all,
            today=today,
        )
    except service.InvestmentError as error:
        code = 409 if isinstance(error, service.LinkConflictError) else 422
        raise HTTPException(status_code=code, detail=str(error)) from None
    return InvestmentSaved(id=movement.id)


@router.delete("/{investment_id}/movements/{movement_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_movement(
    investment_id: uuid.UUID, movement_id: uuid.UUID, session: Session = Depends(get_session)
) -> None:
    try:
        service.remove_movement(session, _get(session, investment_id), movement_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None
