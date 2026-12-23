from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.services.dashboard import Bank, Basis, dashboard, local_today
from app.services.report import monthly_csv

router = APIRouter(tags=["dashboard"])


def selected_month(
    month: str = Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$"), today: date = Depends(local_today)
) -> date:
    if not "1900-01" <= month <= today.strftime("%Y-%m"):
        raise HTTPException(422, "Selecione um mês entre janeiro de 1900 e o mês atual.")
    return date.fromisoformat(month + "-01")


@router.get("/dashboard")
def get_dashboard(
    bank: Bank = "all",
    month: date = Depends(selected_month),
    basis: Basis = "date",
    today: date = Depends(local_today),
    session: Session = Depends(get_session),
) -> dict:
    return dashboard(session, bank, month, basis, today)


@router.get("/reports/monthly.csv")
def download_month(
    bank: Bank = "all",
    month: date = Depends(selected_month),
    basis: Basis = "date",
    today: date = Depends(local_today),
    session: Session = Depends(get_session),
) -> Response:
    name = f"gastos-{month:%Y-%m}-{bank}-{basis}.csv"
    return Response(
        monthly_csv(session, month, today, bank, basis),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{name}"',
            "Cache-Control": "no-store",
        },
    )
