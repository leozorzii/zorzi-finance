# Roadmap

## Fase 1: importar Nubank cartão, listar, categorizar, prévia

- [x] 1. Setup do backend: FastAPI, ruff, pytest com SQLite em memória, config via `.env`
- [x] 2. Modelos Account, Transaction, Category, Rule, ImportLog + 1ª migração Alembic
- [x] 3. Importer Nubank cartão (TDD com fixture anonimizada), detecção de formato, dedup, parcelas
- [x] 4. Cálculo do ciclo do cartão (`effective_date`) como função pura
- [x] 5. Motor de regras (`services/rule_engine.py`) + categorias/regras iniciais
- [x] 6. Endpoints: importar (prévia + confirmar), listar transações, desfazer importação
- [x] 7. Frontend: página Importar (upload, prévia com categorias editáveis, confirmar, histórico com desfazer) e lista de Transações (filtros de mês, conta e categoria) (branch `feat/import-ui`)
- [ ] Backend: filtro de transações por `effective_date` (hoje o filtro de mês usa só a data da compra)
- [ ] Backend: endpoint de regras, para oferecer "transformar correção em regra" na prévia
- [ ] Frontend: testar o fluxo na mão com a API real (fixture `nubank_card_sample.csv`)
- [x] Importador do extrato da conta Nubank em CSV (Pix, débito, entradas), com fixture anonimizada, `external_id` na deduplicação, `Category.kind`, `bank_type` e `note` (branch `feat/account-statement-importer`)
- [ ] UI: fila "A confirmar" com ações Renda / Repasse / Reembolso, e a lista de pessoas conhecidas editável (hoje só em `data/seed.json`)
- [ ] Abater reembolsos (Pix reembolsado) do gasto da categoria no endpoint do dashboard
- [ ] Pagamento de fatura no extrato (hoje já é transferência interna fora dos relatórios) ligado ao cartão por `transfer_pair_id`, e o boleto ao Banco Inter ligado ao cartão Inter quando o importer do Inter existir

## Fase 2: dashboard e metas

- [x] UI do dashboard com dados mockados (branch `feat/dashboard-ui`): bento, seletor de cartão e tema por cartão
- [ ] Endpoint do dashboard no backend e troca do mock por TanStack Query
- [ ] Metas com progresso

## Fase 3: importers do Inter, gastos fixos, parcelas futuras, transferências internas

- [ ] Importação de planilhas .xlsx (pandas + openpyxl), com mapeamento de colunas na prévia
- [ ] Regras de categorização por nome do destinatário do Pix

## Fase 4: investimentos com CDI, IR e projeção de reserva
## Fase 5: integração com Claude
## Fase 6: deploy (Docker, Postgres, autenticação, domínio)
