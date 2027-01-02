import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.schemas.bill_link import (
    BillPaymentsRead,
    LinkCreate,
    LinkCreated,
    LinkRead,
    PaymentSideRead,
    SuggestionRead,
)
from app.services.bill_links import (
    BillLinkError,
    PaymentSide,
    link_payment,
    load_bill_payments,
    unlink_pair,
)

router = APIRouter(prefix="/bill-payments", tags=["bill-payments"])


@router.get("", response_model=BillPaymentsRead)
def get_bill_payments(session: Session = Depends(get_session)) -> BillPaymentsRead:
    """Sugestões de pares, pares confirmados e pagamentos sem a ponta do cartão. Só leitura."""
    data = load_bill_payments(session)

    def read(side: PaymentSide) -> PaymentSideRead:
        return PaymentSideRead(
            transaction_id=side.transaction_id,
            account_name=data.account_names[side.account_id],
            date=side.date,
            amount=side.amount,
        )

    return BillPaymentsRead(
        suggestions=[
            SuggestionRead(
                payment=read(s.match.payment),
                receipt=read(s.match.receipt),
                ambiguous=s.match.ambiguous,
                bill_due_date=s.bill_due_date,
                bill_total=s.bill_total,
                is_partial=s.bill_total is not None and s.match.payment.amount < s.bill_total,
            )
            for s in data.suggestions
        ],
        links=[
            LinkRead(pair_id=link.pair_id, payment=read(link.payment), receipt=read(link.receipt))
            for link in data.links
        ],
        unmatched=[read(side) for side in data.unmatched],
    )


@router.post("/links", response_model=LinkCreated, status_code=status.HTTP_201_CREATED)
def create_link(data: LinkCreate, session: Session = Depends(get_session)) -> LinkCreated:
    try:
        return LinkCreated(
            pair_id=link_payment(session, data.payment_id, data.receipt_id, data.require_unique)
        )
    except BillLinkError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None


@router.delete("/links/{pair_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_link(pair_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    try:
        unlink_pair(session, pair_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None
