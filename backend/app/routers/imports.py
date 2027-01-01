import json
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.routing import APIRoute
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.body_limit import limited_body_route
from app.core.database import get_session
from app.importers.base import ImportFileError
from app.models import Account, ImportLog
from app.schemas.imports import (
    ImportConfirmRead,
    ImportLogRead,
    ImportPreviewRead,
    PreviewRowRead,
)
from app.services.importing import (
    ImportConflictError,
    ImportPreview,
    build_preview,
    confirm_import,
    undo_import,
)

MAX_FILE_BYTES = 5 * 1024 * 1024
# O arquivo, as correções e a moldura do multipart. É o mesmo teto do nginx (`6m`).
MAX_BODY_BYTES = MAX_FILE_BYTES + 1024 * 1024
TOO_LARGE = "Arquivo maior que 5 MB."

router = APIRouter(
    prefix="/imports",
    tags=["imports"],
    route_class=limited_body_route(APIRoute, MAX_BODY_BYTES, TOO_LARGE),
)


def _unprocessable(message: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=message)


def _get_account(session: Session, account_id: uuid.UUID) -> Account:
    account = session.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")
    return account


def _read_upload(file: UploadFile) -> bytes:
    content = file.file.read(MAX_FILE_BYTES + 1)
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail=TOO_LARGE)
    return content


def _parse_overrides(raw: str) -> dict[int, uuid.UUID]:
    """`{"7": "<uuid>"}` -> {7: UUID}: correções de categoria feitas na prévia."""
    try:
        return {int(index): uuid.UUID(cid) for index, cid in json.loads(raw).items()}
    except (ValueError, AttributeError, TypeError):
        raise _unprocessable("Correções de categoria em formato inválido.") from None


def _to_read(account_id: uuid.UUID, preview: ImportPreview) -> ImportPreviewRead:
    rows = [
        PreviewRowRead(
            index=row.index,
            date=row.parsed.date,
            effective_date=row.effective_date,
            description=row.parsed.description,
            original_title=row.parsed.original_title,
            bank_type=row.parsed.bank_type,
            amount=row.parsed.amount,
            type=row.parsed.type,
            installment_number=row.parsed.installment_number,
            total_installments=row.parsed.total_installments,
            is_bill_payment=row.parsed.is_bill_payment,
            category_id=uuid.UUID(row.category_id) if row.category_id else None,
            status=row.status,
        )
        for row in preview.rows
    ]
    new_count = sum(1 for row in rows if row.status == "new")
    return ImportPreviewRead(
        format=preview.format,
        account_id=account_id,
        new_count=new_count,
        duplicate_count=len(rows) - new_count,
        rows=rows,
        warnings=preview.warnings,
    )


# `def`, não `async def`: categorizar um arquivo grande roda numa thread e não prende o loop.
@router.post("/preview", response_model=ImportPreviewRead)
def preview_import(
    account_id: Annotated[uuid.UUID, Form()],
    file: Annotated[UploadFile, File()],
    session: Session = Depends(get_session),
) -> ImportPreviewRead:
    """Mostra o que seria importado. Não grava nada."""
    account = _get_account(session, account_id)
    content = _read_upload(file)
    try:
        return _to_read(account.id, build_preview(session, account, content))
    except ImportFileError as error:
        raise _unprocessable(str(error)) from None


@router.post("", response_model=ImportConfirmRead, status_code=status.HTTP_201_CREATED)
def confirm_import_endpoint(
    account_id: Annotated[uuid.UUID, Form()],
    file: Annotated[UploadFile, File()],
    category_overrides: Annotated[str, Form()] = "{}",
    session: Session = Depends(get_session),
) -> ImportConfirmRead:
    """Confirma: reenvie o mesmo arquivo da prévia (mais as correções de categoria, se houver)."""
    account = _get_account(session, account_id)
    content = _read_upload(file)
    overrides = _parse_overrides(category_overrides)
    try:
        result = confirm_import(
            session, account, file.filename or "arquivo.csv", content, overrides
        )
    except ImportFileError as error:
        raise _unprocessable(str(error)) from None
    except LookupError as error:  # a conta foi excluída no meio do caminho
        raise HTTPException(status_code=404, detail=str(error)) from None
    except ImportConflictError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    return ImportConfirmRead(
        import_id=result.log.id if result.log else None,
        imported=result.imported,
        skipped_duplicates=result.skipped_duplicates,
        warnings=result.warnings,
    )


@router.get("", response_model=list[ImportLogRead])
def list_imports(session: Session = Depends(get_session)) -> list[ImportLog]:
    return list(session.scalars(select(ImportLog).order_by(ImportLog.created_at.desc())))


@router.delete("/{import_id}")
def delete_import(import_id: uuid.UUID, session: Session = Depends(get_session)) -> dict[str, int]:
    """Desfaz a importação inteira."""
    try:
        return {"removed": undo_import(session, import_id)}
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None
