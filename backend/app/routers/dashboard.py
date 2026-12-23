from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.schemas.dashboard import BankFilter, DashboardRead, DateBasis
from app.services.clock import get_today
from app.services.dashboard import load_dashboard

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardRead)
def get_dashboard(
    bank: BankFilter = "all",
    month: Annotated[str | None, Query(pattern=r"^(19|20)\d{2}-(0[1-9]|1[0-2])$")] = None,
    basis: DateBasis = "date",
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> DashboardRead:
    """Gastos do mês (`YYYY-MM`; sem ele, o mês atual) pela data da compra ou pela data de caixa."""
    year, month_number = (int(p) for p in month.split("-")) if month else (today.year, today.month)
    return load_dashboard(
        session, bank=bank, basis=basis, year=year, month=month_number, today=today
    )
