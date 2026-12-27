# 0013: investimentos com CDI, IR e IOF

- **Issue:** #13
- **Situação:** implementada (#41)

Escrita depois do código, a partir das decisões registradas no PR.

## Problema

O app marca "Aplicação RDB" e "Resgate RDB" como investimento e os tira dos gastos, mas não diz quanto há
em cada caixinha. Exemplo inventado: R$ 1.000,00 aplicados há 40 dias a 100% do CDI valem hoje quanto, já
descontado o imposto?

## Proposta

Tela "Investimentos": o usuário cria a caixinha (nome e percentual do CDI), liga a ela os lançamentos de RDB
ou registra à mão, e vê bruto e líquido, sempre como estimativa e com a data da última taxa.

Por dentro: tabelas `investments`, `investment_movements`, `cdi_rates` e `cdi_coverage` (migração `0010`);
endpoints `/investments`, `/investments/{id}/movements` e `POST /investments/rates/refresh`; cálculo puro em
`services/yields.py`; cache das séries 12 e 4389 do SGS em `services/cdi_rates.py`; `CDI_FETCH_ENABLED`.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Dia útil | Dia que tem taxa na série 12; não há calendário de feriados |
| Período de rendimento | Da aplicação (inclusive) ao resgate (exclusive) |
| IOF | Regressivo sobre o rendimento, por aporte, até o 29º dia |
| IR | Por aporte, sobre rendimento menos IOF: 22,5%, 20%, 17,5% e 15% |
| Arredondamento | `Decimal` com 34 dígitos; só o dinheiro é arredondado, meio para cima |
| Resgate | Consome os aportes mais antigos (FIFO); parcial sai na mesma fração do principal |
| Resgate maior que o saldo estimado | Zera os aportes e mostra a diferença |
| Desfazer a importação | Apaga o movimento ligado |
| Banco Central fora do ar | Usa o cache e mostra até que data as taxas vão |
| Mudar o percentual do CDI | Recalcula todo o passado |

## Dados que já existem

A migração `0010` só cria tabelas. Nada importado muda. Testada com `upgrade` e `downgrade` em SQLite e Postgres.

## Critérios de aceite

- [x] Fronteiras de IR (180/181, 360/361, 720/721) e de IOF (29/30 dias) com teste
- [x] Os testes não acessam a rede
- [x] O modo demo funciona sem rede

## Alternativas descartadas

- Adivinhar a caixinha pelo lançamento: o extrato não traz essa informação.
- Gravar o consumo de cada aporte: o FIFO é recalculado na leitura.

## Em aberto

- O valor de "Resgate RDB" é tratado como líquido (o que caiu na conta). Falta conferir num resgate real.
- Falta comparar o saldo estimado com o de uma caixinha real.

Fontes: [Decreto 6.306/2007](https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2007/decreto/d6306.htm) (IOF) e
[Lei 11.033/2004](https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2004/lei/l11033.htm) (IR).
