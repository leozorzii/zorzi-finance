# 0142: entradas e saídas do filtro na lista de lançamentos

- **Issue:** #142
- **Situação:** implementada

## Problema

A lista diz quantos lançamentos há, mas não quanto somam. Para saber quanto foi em "Uber" num mês é preciso somar
página por página, e somar no front daria errado com a paginação.

## Proposta

`GET /transactions` passa a devolver `total_in` (soma dos valores positivos) e `total_out` (soma dos negativos,
com o sinal), em texto decimal. As duas somam **tudo o que o filtro encontra**, não só a página, com as mesmas
condições da contagem (`account_id`, `category_id`, período na `basis` escolhida, `q`,
`exclude_from_reports`). A soma é feita no banco em centavos inteiros, como no painel.

Na tela, acima da lista: quantidade, **Entradas** e **Saídas**.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Nada encontrado | `"0.00"` nos dois; a linha não aparece na tela |
| Só saídas | `total_in` é `"0.00"` |
| Lançamento fora dos relatórios (transferência, investimento, fatura) | **Entra** na soma: é o que está listado. A tela diz isso |
| Reembolso | Entrada comum; não é abatido das saídas (isso é do painel) |

Por isso o número pode ser diferente do gasto do painel.

## Dados que já existem

Nada muda no banco.

## Critérios de aceite

- [x] Os totais não mudam ao trocar de página (teste: `backend/tests/test_transactions_totals.py`).
- [x] Cada filtro e as duas `basis` valem para os totais (mesmo arquivo).
- [x] Sem resultado, os totais são zero (mesmo arquivo).
- [x] A tela mostra entradas e saídas em R$ (`transactions-page.test.tsx`).

## Alternativas descartadas

- Somar no front: só veria a página.
- Deixar de fora o que não entra nos relatórios: o total não bateria com as linhas à vista. Quem quer só o que
  conta filtra por "Só os que entram nos relatórios".
