import json
import re
import uuid
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.body_limit import limited_body_route
from app.core.database import get_session
from app.core.no_echo import NoEchoRoute
from app.importers.annual_plan import (
    MAX_FILE_BYTES,
    AnnualPlan,
    AnnualPlanError,
    AnnualPlanTooLargeError,
)
from app.models import PlanImport
from app.schemas.plan_import import (
    PlanImportRead,
    PlanLineRead,
    PlanMonthRead,
    PlanPreviewRead,
    PlanSplitRead,
    PlanUndoRead,
)
from app.services import plan_imports as service

# A planilha, as escolhas e a moldura do multipart. É o mesmo teto do nginx (`6m`).
MAX_BODY_BYTES = MAX_FILE_BYTES + 1024 * 1024

router = APIRouter(
    prefix="/plan-imports",
    tags=["plan-imports"],
    route_class=limited_body_route(NoEchoRoute, MAX_BODY_BYTES, "Arquivo maior que 5 MB."),
)

_ROW = re.compile(r"[1-9][0-9]{0,6}")


def _error(code: int, message: object) -> HTTPException:
    return HTTPException(status_code=code, detail=str(message))


def _parse_choices(raw: str) -> dict[int, service.Destination]:
    """`{"26": "<uuid>", "71": "saving", "16": "skip"}` -> {26: UUID, 71: "saving", 16: "skip"}.

    Uma linha repetida é erro: o `json` ficaria com a última e trocaria o destino em silêncio.
    """
    try:
        pairs = json.loads(raw, object_pairs_hook=tuple)
        if not isinstance(pairs, tuple) or not all(_ROW.fullmatch(row) for row, _ in pairs):
            raise ValueError
        choices = {
            int(row): value if value in (service.SAVING, service.SKIP) else uuid.UUID(value)
            for row, value in pairs
        }
        if len(choices) != len(pairs):
            raise ValueError
    except (ValueError, AttributeError, TypeError, RecursionError):
        raise _error(422, "Escolhas de destino em formato inválido.") from None
    return choices


def _to_preview(plan: AnnualPlan, split: service.Split, blocked: set) -> PlanPreviewRead:
    parts = {
        "limits": split.limits,
        "saving": split.saving,
        "skipped": split.skipped,
        "pending": split.pending,
        "total": plan.totals,
    }
    return PlanPreviewRead(
        year=plan.year,
        lines=[
            PlanLineRead(row=line.row, name=line.name, group=line.group, total=line.total)
            for line in plan.lines_with_value
        ],
        months=[
            PlanMonthRead(
                month=f"{plan.year}-{index + 1:02d}",
                **{name: amounts[index] for name, amounts in parts.items()},
            )
            for index in range(12)
        ],
        year_total=PlanSplitRead(
            **{name: sum(amounts, Decimal(0)) for name, amounts in parts.items()}
        ),
        blocked_category_ids=sorted(blocked - {service.SAVING}),
        saving_blocked=service.SAVING in blocked,
    )


def _to_read(created: PlanImport) -> PlanImportRead:
    return PlanImportRead(
        id=created.id,
        filename=created.filename,
        year=created.year,
        created_at=created.created_at,
        goals=len(created.goals),
    )


# `def`, e não `async def`: ler a planilha ocupa a CPU, e assim o FastAPI a põe em outra thread.
@router.post("/preview", response_model=PlanPreviewRead)
def preview_plan(
    file: Annotated[UploadFile, File()],
    choices: Annotated[str, Form()] = "{}",
    session: Session = Depends(get_session),
) -> PlanPreviewRead:
    """Mostra as linhas e, com as escolhas já feitas, quanto vai para cada lado. Não grava nada."""
    chosen = _parse_choices(choices)
    try:
        plan, split = service.preview_plan(session, file.file.read(MAX_FILE_BYTES + 1), chosen)
    except AnnualPlanTooLargeError as error:
        raise _error(413, error) from None
    except (AnnualPlanError, service.PlanChoiceError) as error:
        raise _error(422, error) from None
    return _to_preview(plan, split, service.blocked_destinations(session))


@router.post("", response_model=PlanImportRead, status_code=status.HTTP_201_CREATED)
def confirm_plan(
    file: Annotated[UploadFile, File()],
    choices: Annotated[str, Form()],
    session: Session = Depends(get_session),
) -> PlanImportRead:
    """Confirma: reenvie o arquivo da prévia, com um destino para cada linha dela."""
    chosen = _parse_choices(choices)
    try:
        created = service.confirm_plan(
            session, file.filename or "plano.xlsx", file.file.read(MAX_FILE_BYTES + 1), chosen
        )
    except AnnualPlanTooLargeError as error:
        raise _error(413, error) from None
    except (AnnualPlanError, service.PlanChoiceError) as error:
        raise _error(422, error) from None
    except (service.PlanConflictError, service.DatabaseBusyError) as error:
        raise _error(409, error) from None
    return _to_read(created)


@router.get("", response_model=list[PlanImportRead])
def list_plan_imports(session: Session = Depends(get_session)) -> list[PlanImportRead]:
    return [_to_read(created) for created in service.list_plan_imports(session)]


@router.delete("/{plan_import_id}", response_model=PlanUndoRead)
def undo_plan(plan_import_id: uuid.UUID, session: Session = Depends(get_session)) -> PlanUndoRead:
    """Desfaz a importação; as metas editadas depois dela ficam."""
    try:
        removed, kept = service.undo_plan(session, plan_import_id)
    except LookupError as error:
        raise _error(404, error) from None
    except service.DatabaseBusyError as error:
        raise _error(409, error) from None
    return PlanUndoRead(removed=removed, kept=kept)
