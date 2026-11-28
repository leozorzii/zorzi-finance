# Roadmap

## Fase 1: importar Nubank cartão, listar, categorizar, prévia

- [x] 1. Setup do backend: FastAPI, ruff, pytest com SQLite em memória, config via `.env`
- [x] 2. Modelos Account, Transaction, Category, Rule, ImportLog + 1ª migração Alembic
- [x] 3. Importer Nubank cartão (TDD com fixture anonimizada), detecção de formato, dedup, parcelas
- [ ] 4. Cálculo do ciclo do cartão (`effective_date`) como função pura
- [ ] 5. Motor de regras (`services/rule_engine.py`) + categorias/regras iniciais
- [ ] 6. Endpoints: importar (prévia + confirmar), listar transações, desfazer importação
- [ ] 7. Frontend: página Importar e lista de Transações

## Fase 2: dashboard e metas
## Fase 3: importers do Inter, gastos fixos, parcelas futuras, transferências internas
## Fase 4: investimentos com CDI, IR e projeção de reserva
## Fase 5: integração com Claude
## Fase 6: deploy (Docker, Postgres, autenticação, domínio)
