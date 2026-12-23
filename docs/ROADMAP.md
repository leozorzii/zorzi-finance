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
- [x] Backend: endpoint de regras, para oferecer "transformar correção em regra" na prévia
- [x] Frontend: testar o fluxo na mão com a API real (fixture `nubank_card_sample.csv`)
- [x] Importador do extrato da conta Nubank em CSV (Pix, débito, entradas), com fixture anonimizada, `external_id` na deduplicação, `Category.kind`, `bank_type` e `note` (branch `feat/account-statement-importer`)
- [ ] UI: fila "A confirmar" com ações Renda / Repasse / Reembolso, e a lista de pessoas conhecidas editável (hoje só em `data/seed.json`)
- [ ] Abater reembolsos (Pix reembolsado) do gasto da categoria no endpoint do dashboard
- [ ] Pagamento de fatura no extrato (hoje já é transferência interna fora dos relatórios) ligado ao cartão por `transfer_pair_id`, e o boleto ao Banco Inter ligado ao cartão Inter quando o importer do Inter existir

## Fase 2: dashboard e metas

- [x] UI do dashboard com dados mockados (branch `feat/dashboard-ui`): bento, seletor de cartão e tema por cartão
- [x] Endpoint do dashboard e TanStack Query por banco, mês e data da compra ou de caixa
- [x] Relatório mensal com exportação CSV, valores por categoria e dia
- [x] Contas e regras pela interface, teste de condições e criação pela prévia
- [x] Listas de transações e prévia adaptadas a telas pequenas
- [ ] Metas com progresso

## Fase 3: importers do Inter, gastos fixos, parcelas futuras, transferências internas

- [ ] Importação de planilhas .xlsx (pandas + openpyxl), com mapeamento de colunas na prévia
- [ ] Regras de categorização por nome do destinatário do Pix

## Fase 4: investimentos com CDI, IR e projeção de reserva
## Fase 5: Open Finance (Pluggy / Meu Pluggy)

Planejamento em `docs/OPEN_FINANCE.md`. Uso pessoal: até 5 conexões, atualização a cada 24 h, sem atualização manual, autorização de 1 ano.

- [ ] Spike manual (script descartável): confirmar Nubank/Inter no Meu Pluggy, `itemId` único ou por banco, `providerId` × Identificador do CSV, sinal da conta corrente, Caixinhas em `/investments`, fatura aberta
- [ ] Decisões em aberto do documento (httpx, `PENDING`, desfazer sync, `SyncLog` × `ImportLog`)
- [ ] Modelo: `Account.provider/external_id/item_id/card_brand/card_last4/credit_limit/available_limit`, `Transaction.status/sync_id`, migração
- [ ] `providers/pluggy.py`: cliente (auth, paginação, 429) e conversores puros para `ParsedTransaction`, com fixtures anonimizadas (TDD)
- [ ] Regra de uma fonte por conta e migração CSV → Pluggy com corte por data e prévia
- [ ] Conciliação de cartão (id recriado perto do fechamento, `stale`, `createdAtFrom`)
- [ ] `services/sync.py`, `SyncLog` com desfazer, botão "Sincronizar" e sync ao iniciar (respeitando `lastUpdatedAt`)
- [ ] Tema por instituição e `BankCardSelector` com as contas reais
- [ ] Faturas (`/bills`) alimentando `effective_date`, mantendo o ciclo como fallback
- [ ] Investimentos da Pluggy conferindo o saldo da Fase 4
- [ ] Aviso de vencimento da autorização (`consentExpiresAt`) e do client secret (180 dias)

## Fase 6: integração com Claude
## Fase 7: deploy (Docker, Postgres, autenticação, domínio)

- [x] Compose local com Postgres, API e front, migrações e prontidão
- [x] CI para SQLite, Postgres e frontend
- [ ] Autenticação, HTTPS e backup antes de publicar
