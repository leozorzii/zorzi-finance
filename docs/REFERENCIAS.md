# Referências

Ideias deste projeto inspiradas no [Securo](https://github.com/securo-finance/securo) (AGPL-3.0). Nenhum código foi copiado: cada item abaixo foi reimplementado do zero.

| Ideia | Consultado no Securo | Onde aplicamos |
|---|---|---|
| `effective_date` (data de caixa; no cartão, vencimento da fatura) | `backend/app/models/transaction.py`, `backend/app/services/credit_card_service.py` | `backend/app/models/transaction.py` (campo; o cálculo do ciclo do cartão vem depois) |
| `raw_data` com a linha original do arquivo | `backend/app/models/transaction.py` | `backend/app/models/transaction.py` |
| `ImportLog` com desfazer importação | `backend/app/models/import_log.py` | `backend/app/models/import_log.py` (o "desfazer" é do passo do importer) |
| `transfer_pair_id` para transferências internas | `backend/app/services/transfer_detection_service.py` | `backend/app/models/transaction.py` (só a coluna; detecção vem depois) |
| Motor de regras como função pura | `backend/app/services/rule_engine.py` | a definir |
| Testes com SQLite em memória | `backend/tests/conftest.py` | `backend/tests/conftest.py` (engine `sqlite://` + `StaticPool`, fixtures próprias e síncronas) |

O dashboard, as telas de contas e regras e o "reaplicar regras ao histórico" (branch `arena/claude`) foram feitos sem consultar o Securo.

Diferenças deliberadas em relação ao Securo: um usuário só (sem workspace/user_id), SQLAlchemy síncrono, `effective_date` sem hook automático, `CheckConstraint` de sinal×tipo e de dias do cartão.

## Processo de desenvolvimento

O fluxo de contribuição e o CI partem de práticas que o autor conheceu num projeto privado de equipe. Só as ideias vieram: arquivos e scripts foram escritos do zero para este repositório.

| Ideia | Onde aplicamos | O que mudou aqui |
|---|---|---|
| Um check único que resume o CI | `.github/workflows/ci.yml` (`CI Success`) | Reprova também job pulado ou cancelado |
| Modelo de PR com checklist | `.github/PULL_REQUEST_TEMPLATE.md` | Itens de dinheiro, dois bancos e dados reais |
| Título de PR em Conventional Commits | `CONTRIBUTING.md` | Vira a mensagem do merge commit |

## Componentes de terceiros

| Componente | Origem | Onde está | Alterações |
|---|---|---|---|
| Analytics Bento | [vasnev.art](https://vasnev.art) (via 21st.dev) | `frontend/src/components/ui/analytics-bento.tsx` | pt-BR com Intl e `labels`, delta com semântica de gasto, cores por tokens CSS, card B genérico por dia do mês, acessibilidade do treemap e do seletor de ano; terceiro conjunto de ondas para contas de outras instituições, gráfico com um dia só, treemap sem gastos e radar com escala a partir do zero. Crédito mantido no cabeçalho do arquivo e no selo do rodapé. |
