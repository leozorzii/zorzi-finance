from datetime import date
from decimal import Decimal
from itertools import groupby

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.schemas.installments import (
    InstallmentsRead,
    UpcomingInstallmentRead,
    UpcomingMonthRead,
)
from app.services.clock import get_today
from app.services.installments import load_projection

router = APIRouter(prefix="/installments", tags=["installments"])


@router.get("", response_model=InstallmentsRead)
def get_installments(
    today: date = Depends(get_today), session: Session = Depends(get_session)
) -> InstallmentsRead:
    """Parcelas já compradas que ainda vão cair, agrupadas pelo mês de vencimento."""
    projection = load_projection(session, today)
    months = []
    for month, group in groupby(projection.items, key=lambda i: i.due_date.strftime("%Y-%m")):
        items = [
            UpcomingInstallmentRead(
                account_id=item.card.id,
                account_name=item.card.name,
                description=item.description,
                category_name=item.category_name,
                category_color=item.category_color,
                installment_number=item.installment_number,
                total_installments=item.total_installments,
                amount=item.amount,
                due_date=item.due_date,
                ambiguous=item.ambiguous,
            )
            for item in group
        ]
        total = sum((item.amount for item in items), Decimal(0))
        months.append(UpcomingMonthRead(month=month, total=total, items=items))
    return InstallmentsRead(
        total=sum((month.total for month in months), Decimal(0)),
        past_due_count=projection.past_due_count,
        months=months,
    )
