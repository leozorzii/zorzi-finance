from app.services.text import normalize_text


def test_normalize_text_uppercases_and_strips_accents() -> None:
    assert normalize_text("Pagamento Atenção à Fatura") == "PAGAMENTO ATENCAO A FATURA"


def test_normalize_text_collapses_whitespace_and_trims() -> None:
    assert normalize_text("  Uber   *Trip \t Help.U ") == "UBER *TRIP HELP.U"
