"""Regras padrão contra nomes que se parecem com marcas (sobrenomes, cidades, outras lojas)."""

from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.seed import seed_defaults
from app.services.categorization import categorize as run_rules
from app.services.categorization import load_rule_set
from app.services.rule_engine import RuleInput

SENT = "Transferência enviada pelo Pix"
RECEIVED = "Transferência recebida pelo Pix"
DEBIT = "Compra no débito"


def categorize(
    session: Session,
    description: str,
    amount: str,
    bank_type: str | None = None,
    *,
    known_people: tuple[str, ...] = (),
) -> str:
    """Nome da categoria que a importação daria a um lançamento."""
    seed_defaults(session, known_people=known_people)
    names = {str(c.id): c.name for c in session.scalars(select(Category))}
    result = run_rules(
        RuleInput(description, Decimal(amount), bank_type or ""),
        account_type="checking" if bank_type else "credit_card",
        bill_payment=False,
        rule_set=load_rule_set(session),
    )
    return names[result.category_id]


# --- N1a: "barb" casava com sobrenome ---------------------------------------------------------


@pytest.mark.parametrize(
    ("description", "amount", "bank_type", "expected"),
    [
        ("JOAO BARBOSA (Transferência enviada)", "-50.00", SENT, "Pix para pessoas"),
        (
            "JOAO BARBOSA - •••.111.222-•• - BCO EXEMPLO (0001) Agência: 1 Conta: 1-1",
            "-50.00",
            SENT,
            "Pix para pessoas",
        ),
        (
            "JOAO BARBOSA - •••.111.222-•• - BCO EXEMPLO (0001) Agência: 1 Conta: 1-1",
            "80.00",
            RECEIVED,
            "Renda",
        ),
        ("BÁRBARA LIMA (Transferência enviada)", "-10.00", SENT, "Pix para pessoas"),
        ("JOSE BARBEIRO (Transferência enviada)", "-10.00", SENT, "Pix para pessoas"),
        ("ANA SALGADO (Transferência enviada)", "-10.00", SENT, "Pix para pessoas"),
    ],
)
def test_pix_with_a_person_is_never_a_shop(
    session: Session, description: str, amount: str, bank_type: str, expected: str
) -> None:
    assert categorize(session, description, amount, bank_type) == expected


@pytest.mark.parametrize(
    ("description", "bank_type"),
    [
        ("BARBEARIA NAVALHA", DEBIT),
        ("Pg *Barbearia do Zé", None),
        ("DOMBARBEARIA", None),
        ("The Barber Shop", None),
        ("BARBERSHOP 12", DEBIT),
        ("BARBEIRO DA VILA", DEBIT),
        ("BARBEARIA NAVALHA (Transferência enviada)", SENT),
    ],
)
def test_real_barbershops_still_match(
    session: Session, description: str, bank_type: str | None
) -> None:
    assert categorize(session, description, "-40.00", bank_type) == "Barbearia"


def test_pix_received_from_a_shop_is_income_but_a_refund_keeps_the_category(
    session: Session,
) -> None:
    shop = "RESTAURANTE EXEMPLO LTDA - 11.111.111/0001-11 - BCO EXEMPLO (0001)"

    assert categorize(session, shop, "900.00", RECEIVED) == "Renda"
    assert categorize(session, shop, "30.00", "Reembolso recebido pelo Pix") == "Alimentação"


# --- N1b: Mercado Livre não é supermercado ----------------------------------------------------


@pytest.mark.parametrize(
    "description", ["MERCADO LIVRE", "MERCADOLIVRE", "MERCADOLIVRE*LOJA X", "Pg *Mercado Livre"]
)
def test_mercado_livre_is_online_shopping(session: Session, description: str) -> None:
    assert categorize(session, description, "-99.90") == "Compras online"


@pytest.mark.parametrize("description", ["MERCADO DO BAIRRO", "SUPERMERCADO SOL", "MINIMERCADO"])
def test_groceries_are_still_food(session: Session, description: str) -> None:
    assert categorize(session, description, "-20.00") == "Alimentação"


@pytest.mark.parametrize("description", ["MERCADO PAGO", "MERCADOPAGO *FULANO"])
def test_mercado_pago_is_a_payment_service_not_groceries(
    session: Session, description: str
) -> None:
    assert categorize(session, description, "-20.00") == "Outros"


# --- N1c: Uber de verdade ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "description", ["UBERLANDIA PAPELARIA", "UBERABA LANCHES", "HUBER MODAS", "GUBERT ME"]
)
def test_words_that_contain_uber_are_not_rides(session: Session, description: str) -> None:
    assert categorize(session, description, "-15.00") != "Transporte por app"


@pytest.mark.parametrize(
    "description", ["Uber Uber *Trip Help.U", "UBER *TRIP", "UBERTRIP", "DL*UBERRIDES", "UBER"]
)
def test_real_uber_still_matches(session: Session, description: str) -> None:
    assert categorize(session, description, "-15.00") == "Transporte por app"


# --- N1d: pessoa conhecida só como palavra inteira --------------------------------------------


def test_known_person_only_matches_as_a_whole_word(session: Session) -> None:
    people = ("Ana",)

    def category(description: str) -> str:
        return categorize(session, description, "-12.00", SENT, known_people=people)

    assert category("BANANA PRATA") == "Outros"
    assert category("MARIANA LIMA (Transferência enviada)") == "Pix para pessoas"
    assert category("ANA (Transferência enviada)") == "A confirmar"
    assert category("Aná - •••.111.222-•• - BCO") == "A confirmar"


# --- Regras editadas pelo usuário -------------------------------------------------------------


def test_barbershop_rule_edited_by_the_user_survives_the_new_seed(session: Session) -> None:
    seed_defaults(session)
    rule = session.scalars(select(Rule).where(Rule.name == "Barbearia")).one()
    rule.conditions = [{"field": "description", "op": "contains", "value": "MEU BARBEIRO"}]
    session.commit()

    seed_defaults(session)

    session.refresh(rule)
    assert rule.conditions == [{"field": "description", "op": "contains", "value": "MEU BARBEIRO"}]
