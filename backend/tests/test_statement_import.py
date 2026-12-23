"""Importação do extrato da conta Nubank de ponta a ponta: parser + regras + persistência."""

import csv
import json
import uuid
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.importers.base import ImportFileError
from app.models import Account, Category, Rule, Transaction
from app.seed import load_known_people, seed_defaults
from app.services.importing import build_preview, confirm_import

FIXTURES = Path(__file__).parent / "fixtures"
STATEMENT = (FIXTURES / "nubank_statement_sample.csv").read_bytes()
CARD_CSV = (FIXTURES / "nubank_card_sample.csv").read_bytes()
KNOWN_PEOPLE = ["ROBERTO ALVES TEIXEIRA", "SILVIA RAMOS TEIXEIRA"]
EXCLUDED_CATEGORIES = {"Transferência interna", "Investimento", "A confirmar", "Repasse"}

NAMED_COLORS = {f"tag-{n}" for n in range(1, 15)} | {"neutral"}


def expected_rows() -> list[dict[str, str]]:
    with open(FIXTURES / "nubank_statement_expected.csv", encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


@pytest.fixture
def checking(session: Session) -> Account:
    seed_defaults(session, known_people=KNOWN_PEOPLE)
    account = Account(name="Nubank Conta", type="checking", institution="nubank")
    session.add(account)
    session.commit()
    return account


def names_by_id(session: Session) -> dict[str, str]:
    return {str(c.id): c.name for c in session.scalars(select(Category))}


def test_preview_classifies_every_row_like_the_gabarito(
    session: Session, checking: Account
) -> None:
    preview = build_preview(session, checking, STATEMENT)
    names = names_by_id(session)

    assert preview.format == "nubank_statement"
    assert len(preview.rows) == 78
    for row, want in zip(preview.rows, expected_rows(), strict=True):
        label = f"linha {want['index']}"
        assert names[row.category_id] == want["category"], label
        assert row.status == "new"
        assert row.effective_date == row.parsed.date  # conta corrente: data de caixa = data


def test_confirm_persists_original_fields_and_import_log(
    session: Session, checking: Account
) -> None:
    result = confirm_import(session, checking, "extrato.csv", STATEMENT, {})

    assert (result.imported, result.skipped_duplicates) == (78, 0)
    assert result.log.format == "nubank_statement"
    assert result.log.total_credit == Decimal("7802.80")
    assert result.log.total_debit == Decimal("7459.34")

    fatura = session.scalars(
        select(Transaction).where(Transaction.bank_type == "Pagamento de fatura")
    ).one()
    assert fatura.description == ""  # o banco não mandou descrição: nada é inventado
    assert fatura.amount == Decimal("-794.63")
    assert fatura.external_id is not None
    assert fatura.raw_data["Descrição"] == "Pagamento de fatura"
    assert fatura.note is None
    assert fatura.source == "csv"


def test_excluded_categories_are_left_out_of_reports_automatically(
    session: Session, checking: Account
) -> None:
    confirm_import(session, checking, "extrato.csv", STATEMENT, {})
    names = names_by_id(session)

    for transaction in session.scalars(select(Transaction)):
        category = names[str(transaction.category_id)]
        assert transaction.exclude_from_reports == (category in EXCLUDED_CATEGORIES), category
    excluded = session.scalar(
        select(func.count()).select_from(Transaction).where(Transaction.exclude_from_reports)
    )
    assert excluded == 10  # fatura, boleto Inter, 3 RDB e 5 Pix a confirmar


def test_reimporting_the_same_file_duplicates_nothing(session: Session, checking: Account) -> None:
    confirm_import(session, checking, "extrato.csv", STATEMENT, {})

    again = confirm_import(session, checking, "extrato.csv", STATEMENT, {})

    assert (again.imported, again.skipped_duplicates, again.log) == (0, 78, None)
    assert session.scalar(select(func.count()).select_from(Transaction)) == 78


def test_overlapping_statement_only_imports_the_new_rows(
    session: Session, checking: Account
) -> None:
    lines = STATEMENT.decode("utf-8").splitlines()
    header, body = lines[0], lines[1:]
    first = "\n".join([header, *body[:50]]) + "\n"
    second = "\n".join([header, *body[30:]]) + "\n"  # 20 linhas repetidas no meio

    confirm_import(session, checking, "parte1.csv", first.encode(), {})
    result = confirm_import(session, checking, "parte2.csv", second.encode(), {})

    assert (result.imported, result.skipped_duplicates) == (28, 20)
    assert session.scalar(select(func.count()).select_from(Transaction)) == 78


def test_category_override_from_the_preview_wins_and_updates_exclusion(
    session: Session, checking: Account
) -> None:
    ids = {name: cid for cid, name in names_by_id(session).items()}
    first_confirm = next(i for i, w in enumerate(expected_rows()) if w["category"] == "A confirmar")
    confirm_import(
        session, checking, "extrato.csv", STATEMENT, {first_confirm: uuid.UUID(ids["Renda"])}
    )

    chosen = session.scalars(
        select(Transaction).where(Transaction.category_id == uuid.UUID(ids["Renda"]))
    ).all()
    resolved = next(
        t for t in chosen if t.external_id == expected_rows()[first_confirm]["external_id"]
    )
    assert resolved.exclude_from_reports is False


def test_statement_needs_a_checking_account(session: Session, checking: Account) -> None:
    card = Account(
        name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add(card)
    session.commit()

    with pytest.raises(ImportFileError, match="não corresponde ao tipo da conta"):
        build_preview(session, card, STATEMENT)
    with pytest.raises(ImportFileError, match="não corresponde ao tipo da conta"):
        build_preview(session, checking, CARD_CSV)


def test_card_bill_payment_also_becomes_internal_transfer(session: Session) -> None:
    seed_defaults(session)
    card = Account(
        name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add(card)
    session.commit()

    preview = build_preview(session, card, CARD_CSV)
    payment = next(r for r in preview.rows if r.parsed.is_bill_payment)

    assert names_by_id(session)[payment.category_id] == "Transferência interna"


# --- seed -----------------------------------------------------------------------------------


def test_seed_creates_categories_with_kinds(session: Session) -> None:
    seed_defaults(session)

    kinds = {c.name: c.kind for c in session.scalars(select(Category))}
    assert kinds["Transferência interna"] == "transfer"
    assert kinds["Repasse"] == "transfer"
    assert kinds["Investimento"] == "investment"
    assert kinds["A confirmar"] == "pending"
    assert kinds["Renda"] == "income"
    assert kinds["Outros"] == "expense"
    assert kinds["Delivery"] == "expense"


def test_every_default_category_has_a_color_from_the_theme_palette(session: Session) -> None:
    seed_defaults(session)

    colors = {c.name: c.color for c in session.scalars(select(Category))}
    assert all(color in NAMED_COLORS for color in colors.values()), colors
    # Categorias de significado diferente não dividem a cor, exceto as transferências.
    spending = {
        n: c for n, c in colors.items() if n not in {"Transferência interna", "Repasse", "Outros"}
    }
    assert len(set(spending.values())) == len(spending)


def test_every_preview_row_has_a_named_category_and_a_readable_label(
    session: Session, checking: Account
) -> None:
    preview = build_preview(session, checking, STATEMENT)

    for row in preview.rows:
        assert row.category_id is not None
        assert row.parsed.description or row.parsed.bank_type  # sempre há como identificar


def test_seed_is_idempotent_and_updates_default_rules(session: Session) -> None:
    seed_defaults(session, known_people=KNOWN_PEOPLE)
    seed_defaults(session, known_people=KNOWN_PEOPLE)
    old = session.scalars(select(Rule).where(Rule.name == "Apps de transporte")).one()
    old.conditions = [{"field": "description", "op": "regex", "value": "uber|^99"}]  # regra antiga
    old.seed_signature = None  # gravada antes da coluna existir: ainda é do seed
    session.commit()

    seed_defaults(session, known_people=KNOWN_PEOPLE)

    rule = session.scalars(select(Rule).where(Rule.name == "Apps de transporte")).one()
    assert "99 TECNOLOGIA" in rule.conditions[0]["value"]
    assert (
        session.scalar(
            select(func.count()).select_from(Rule).where(Rule.name == "Apps de transporte")
        )
        == 1
    )


def test_default_rule_edited_by_the_user_is_not_overwritten_by_the_seed(session: Session) -> None:
    seed_defaults(session, known_people=KNOWN_PEOPLE)
    categories = {c.name: c for c in session.scalars(select(Category))}
    rule = session.scalars(select(Rule).where(Rule.name == "Apps de transporte")).one()
    rule.actions = {"set_category": str(categories["Lazer"].id)}  # usuário trocou a categoria
    rule.priority = 3
    session.commit()

    seed_defaults(session, known_people=KNOWN_PEOPLE)  # próxima inicialização

    session.refresh(rule)
    assert rule.actions == {"set_category": str(categories["Lazer"].id)}
    assert rule.priority == 3
    # As regras que o usuário não mexeu continuam sendo realinhadas.
    other = session.scalars(select(Rule).where(Rule.name == "Delivery")).one()
    assert other.seed_signature is not None


def test_untouched_default_rules_still_receive_seed_updates(session: Session) -> None:
    seed_defaults(session, known_people=KNOWN_PEOPLE)
    rule = session.scalars(select(Rule).where(Rule.name == "Barbearia")).one()
    stale_signature = rule.seed_signature  # o que o seed gravou na versão anterior
    rule.conditions = [{"field": "description", "op": "contains", "value": "ANTIGO"}]
    rule.seed_signature = _signature_of(rule)  # simula um seed antigo: ninguém editou depois
    session.commit()

    seed_defaults(session, known_people=KNOWN_PEOPLE)

    session.refresh(rule)
    assert rule.conditions != [{"field": "description", "op": "contains", "value": "ANTIGO"}]
    assert rule.seed_signature == stale_signature


def _signature_of(rule: Rule) -> str:
    from app.seed import _signature

    return _signature(rule.priority, rule.conditions, rule.actions)


def test_known_people_rule_is_deactivated_when_the_list_is_emptied(session: Session) -> None:
    seed_defaults(session, known_people=KNOWN_PEOPLE)
    rule = session.scalars(
        select(Rule).where(Rule.name == "Pessoas conhecidas (a confirmar)")
    ).one()
    assert rule.is_active is True

    seed_defaults(session, known_people=[])

    session.refresh(rule)
    assert rule.is_active is False


def test_load_known_people_reads_the_personal_seed_file(tmp_path: Path) -> None:
    seed_file = tmp_path / "seed.json"
    seed_file.write_text(json.dumps({"known_people": ["Fulano de Tal", " "]}), encoding="utf-8")

    assert load_known_people(seed_file) == ["Fulano de Tal"]
    assert load_known_people(tmp_path / "nao-existe.json") == []
    seed_file.write_text("{}", encoding="utf-8")
    assert load_known_people(seed_file) == []


def test_load_known_people_rejects_a_malformed_file(tmp_path: Path) -> None:
    seed_file = tmp_path / "seed.json"
    seed_file.write_text("{ isso não é json", encoding="utf-8")

    with pytest.raises(ValueError, match="seed.json"):
        load_known_people(seed_file)


# --- API: nota e categoria ----------------------------------------------------------------


@pytest.fixture
def imported_id(client: TestClient, session: Session, checking: Account) -> str:
    confirm_import(session, checking, "extrato.csv", STATEMENT, {})
    return str(session.scalars(select(Transaction.id).limit(1)).first())


def test_note_is_editable_and_separate_from_the_bank_description(
    client: TestClient, imported_id: str
) -> None:
    before = client.get("/transactions", params={"limit": 500}).json()["items"]
    original = next(t for t in before if t["id"] == imported_id)

    response = client.patch(
        f"/transactions/{imported_id}/note", json={"note": "  almoço com a turma "}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["note"] == "almoço com a turma"
    assert body["description"] == original["description"]  # o dado do banco não muda
    assert body["bank_type"] == original["bank_type"]


def test_empty_note_clears_it(client: TestClient, imported_id: str) -> None:
    client.patch(f"/transactions/{imported_id}/note", json={"note": "algo"})

    body = client.patch(f"/transactions/{imported_id}/note", json={"note": "   "}).json()

    assert body["note"] is None


def test_note_on_unknown_transaction_is_404(client: TestClient) -> None:
    response = client.patch(
        "/transactions/00000000-0000-0000-0000-000000000099/note", json={"note": "x"}
    )

    assert response.status_code == 404


def test_changing_category_recomputes_exclude_from_reports(
    client: TestClient, session: Session, imported_id: str
) -> None:
    categories = {c["name"]: c["id"] for c in client.get("/categories").json()}
    assert {"Renda", "Repasse", "A confirmar"} <= categories.keys()
    pending = next(
        t
        for t in client.get("/transactions", params={"limit": 500}).json()["items"]
        if t["category_id"] == categories["A confirmar"]
    )
    assert pending["exclude_from_reports"] is True

    as_income = client.patch(
        f"/transactions/{pending['id']}/category", json={"category_id": categories["Renda"]}
    ).json()
    as_pass_through = client.patch(
        f"/transactions/{pending['id']}/category", json={"category_id": categories["Repasse"]}
    ).json()

    assert as_income["exclude_from_reports"] is False
    assert as_pass_through["exclude_from_reports"] is True


def test_transactions_expose_bank_type_and_note(client: TestClient, imported_id: str) -> None:
    items = client.get("/transactions", params={"limit": 500}).json()["items"]

    fatura = next(t for t in items if t["bank_type"] == "Pagamento de fatura")
    assert fatura["description"] == ""
    assert fatura["note"] is None
    assert len(items) == 78


def test_preview_api_exposes_bank_type(client: TestClient, checking: Account) -> None:
    response = client.post(
        "/imports/preview",
        data={"account_id": str(checking.id)},
        files={"file": ("extrato.csv", STATEMENT, "text/csv")},
    )

    assert response.status_code == 200
    rows = response.json()["rows"]
    assert rows[0]["bank_type"] == "Compra no débito"
    assert next(r for r in rows if r["is_bill_payment"])["description"] == ""


# --- busca --------------------------------------------------------------------------------


def test_transactions_can_be_searched_by_text(client: TestClient, imported_id: str) -> None:
    def search(text: str) -> list[dict]:
        return client.get("/transactions", params={"q": text, "limit": 500}).json()["items"]

    assert {t["description"] for t in search("cantina")} == {"CANTINA BLOCO 7"}
    assert len(search("cantina")) == 8
    assert all("99 FOOD" in t["description"] for t in search("99 food"))
    # Acha pelo tipo do banco quando a descrição é vazia.
    assert [t["bank_type"] for t in search("pagamento de fatura")] == ["Pagamento de fatura"]
    assert search("nada disso existe") == []
    assert len(search("   ")) == 78  # busca em branco não filtra


def test_transactions_can_be_filtered_by_exclusion_from_reports(
    client: TestClient, imported_id: str
) -> None:
    def count(flag: str | None) -> int:
        params = {"limit": 500}
        if flag is not None:
            params["exclude_from_reports"] = flag
        return client.get("/transactions", params=params).json()["total"]

    assert count(None) == 78
    assert count("true") == 10  # transferência, investimento, a confirmar e fatura
    assert count("false") == 68


def test_search_also_looks_at_the_user_note(client: TestClient, imported_id: str) -> None:
    client.patch(f"/transactions/{imported_id}/note", json={"note": "aniversário da Ana"})

    found = client.get("/transactions", params={"q": "aniversário"}).json()

    assert [t["id"] for t in found["items"]] == [imported_id]
    assert found["total"] == 1


@pytest.mark.parametrize(
    ("description", "expected"),
    [
        ("PROFIT SANTA MARIA", True),  # academia
        ("LABIMED ANALISES CLINI", True),  # laboratório
        ("PROFITABLE LTDA", False),  # \bPROFIT\b não pega palavras maiores
    ],
)
def test_health_rule_covers_gym_and_lab_names(
    session: Session, description: str, expected: bool
) -> None:
    import re

    from app.services.text import normalize_text

    seed_defaults(session)
    rule = session.scalars(select(Rule).where(Rule.name == "Saúde")).one()
    pattern = rule.conditions[0]["value"]

    assert bool(re.search(pattern, normalize_text(description))) is expected


@pytest.mark.parametrize(
    ("description", "amount", "expected"),
    [
        ("JOAO BARBOSA (Transferência enviada)", "-1.00", "Pix para pessoas"),
        ("JOAO BARBOSA", "1.00", "Renda"),
        ("BARBEARIA DO JOAO", "-1.00", "Barbearia"),
        ("NAVALHA BARBER SHOP", "-1.00", "Barbearia"),
        ("MERCADO LIVRE", "-1.00", "Compras online"),
        ("MERCADOLIVRE", "-1.00", "Compras online"),
        ("MERCADO DO BAIRRO", "-1.00", "Alimentação"),
        ("UBERLANDIA PAPELARIA", "-1.00", "Outros"),
        ("Uber *Trip", "-1.00", "Transporte por app"),
        ("BANANA PRATA", "-1.00", "Outros"),
        ("ANA SILVA", "1.00", "A confirmar"),
    ],
)
def test_preview_uses_whole_names(
    session: Session, checking: Account, description: str, amount: str, expected: str
) -> None:
    seed_defaults(session, known_people=["Ana"])
    kind = (
        "Transferência recebida pelo Pix" if amount == "1.00" else "Transferência enviada pelo Pix"
    )
    content = (
        f"Data,Valor,Identificador,Descrição\n01/12/2026,{amount},id-1,{kind} - {description}\n"
    )
    row = build_preview(session, checking, content.encode()).rows[0]
    assert names_by_id(session)[row.category_id] == expected


def test_seed_preserves_custom_category(session: Session, checking: Account) -> None:
    category = session.scalars(select(Category).where(Category.name == "Repasse")).one()
    category.kind, category.color = "expense", "tag-2"
    session.commit()
    seed_defaults(session)
    session.refresh(category)
    assert (category.kind, category.color) == ("expense", "tag-2")


def test_clear_category_recomputes_exclusion(client: TestClient, imported_id: str) -> None:
    categories = {c["name"]: c["id"] for c in client.get("/categories").json()}
    items = client.get("/transactions", params={"limit": 500}).json()["items"]
    purchase = next(t for t in items if t["bank_type"] == "Compra no débito")
    payment = next(t for t in items if t["bank_type"] == "Pagamento de fatura")
    url = f"/transactions/{purchase['id']}/category"
    response = client.patch(url, json={"category_id": categories["Repasse"]})
    assert response.json()["exclude_from_reports"] is True
    assert client.patch(url, json={"category_id": None}).json()["exclude_from_reports"] is False
    response = client.patch(f"/transactions/{payment['id']}/category", json={"category_id": None})
    assert response.json()["exclude_from_reports"] is True


@pytest.mark.parametrize("query", ["farmacia", "FARMÁCIA", "%", "_"])
def test_search_is_literal_and_accent_insensitive(
    client: TestClient, session: Session, checking: Account, query: str
) -> None:
    content = (
        "Data,Valor,Identificador,Descrição\n"
        "01/12/2026,-1.00,id-1,Compra no débito - Farmácia 10%_A\n"
        "02/12/2026,-1.00,id-2,Compra no débito - Padaria\n"
    )
    confirm_import(session, checking, "teste.csv", content.encode(), {})
    body = client.get("/transactions", params={"q": query, "limit": 1}).json()
    assert body["total"] == 1
    assert body["items"][0]["description"] == "Farmácia 10%_A"


def test_invalid_stored_regex_warns_once_and_keeps_preview(
    client: TestClient, session: Session, checking: Account, caplog: pytest.LogCaptureFixture
) -> None:
    category = session.scalars(select(Category).where(Category.name == "Repasse")).one()
    session.add(
        Rule(
            name="Antiga",
            priority=1,
            conditions=[{"field": "description", "op": "regex", "value": "["}],
            actions={"set_category": str(category.id)},
        )
    )
    session.commit()
    response = client.post(
        "/imports/preview",
        data={"account_id": str(checking.id)},
        files={"file": ("extrato.csv", STATEMENT, "text/csv")},
    )
    assert response.status_code == 200
    assert response.json()["new_count"] == 78
    assert len([m for m in caplog.messages if "Regra inválida" in m]) == 1


def test_stale_preview_conflict_rolls_back_whole_batch(
    client: TestClient, session: Session, checking: Account, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.models import ImportLog
    from app.services import importing

    # Ambas as requisições viram as linhas como novas antes do primeiro commit.
    preview = build_preview(session, checking, STATEMENT)
    confirm_import(session, checking, "extrato.csv", STATEMENT, {})
    monkeypatch.setattr(importing, "build_preview", lambda *_: preview)
    response = client.post(
        "/imports",
        data={"account_id": str(checking.id)},
        files={"file": ("extrato.csv", STATEMENT, "text/csv")},
    )
    assert response.status_code == 409
    assert "outra importação" in response.json()["detail"]
    assert session.scalar(select(func.count()).select_from(Transaction)) == 78
    assert session.scalar(select(func.count()).select_from(ImportLog)) == 1


def test_reject_invalid_regex_on_create_and_edit(
    client: TestClient, session: Session, checking: Account
) -> None:
    category = session.scalars(select(Category).where(Category.name == "Repasse")).one()
    condition = {"field": "description", "op": "regex", "value": "["}
    payload = {
        "name": "Teste",
        "conditions": [
            {"field": "description", "op": "equals", "value": "A"},
            condition,
        ],
        "actions": {"set_category": str(category.id)},
    }
    response = client.post("/rules", json=payload)
    assert response.status_code == 422
    assert "inválida" in response.json()["detail"]
    assert session.scalar(select(Rule).where(Rule.name == "Teste")) is None

    condition["value"] = "^A"
    saved = client.post("/rules", json=payload)
    assert saved.status_code == 201
    rule_id = saved.json()["id"]
    condition["value"] = "("
    response = client.put(f"/rules/{rule_id}", json=payload)
    assert response.status_code == 422
    assert "inválida" in response.json()["detail"]
    session.expire_all()
    assert session.get(Rule, uuid.UUID(rule_id)).conditions[1]["value"] == "^A"
