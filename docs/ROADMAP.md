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
- [ ] Importador do extrato da conta Nubank (Pix, débito, entradas), com testes a partir de fixture anonimizada do CSV real (vou fornecer um exemplo)
- [ ] Pagamento de fatura no extrato vira transferência interna ligada ao cartão (transfer_pair_id), nunca gasto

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
