from datetime import date

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.routers.dashboard import MonthParam, year_and_month
from app.schemas.dashboard import BankFilter, DateBasis
from app.services.clock import get_today
from app.services.report import monthly_csv

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/monthly.csv")
def download_monthly_csv(
    bank: BankFilter = "all",
    month: MonthParam = None,
    basis: DateBasis = "date",
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> Response:
    """Os gastos do mês, um por linha, com o mesmo filtro e o mesmo total do dashboard."""
    year, month_number = year_and_month(month, today)
    content = monthly_csv(
        session, bank=bank, basis=basis, year=year, month=month_number, today=today
    )
    view = "compra" if basis == "date" else "caixa"
    filename = f"gastos-{year}-{month_number:02d}-{bank}-{view}.csv"
    return Response(
        content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",  # dado financeiro: o navegador não guarda cópia
        },
    )
