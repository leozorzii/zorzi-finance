# Roadmap

## Fase 1: importar Nubank cartão, listar, categorizar, prévia

- [x] 1. Setup do backend: FastAPI, ruff, pytest com SQLite em memória, config via `.env`
- [x] 2. Modelos Account, Transaction, Category, Rule, ImportLog + 1ª migração Alembic
- [x] 3. Importer Nubank cartão (TDD com fixture anonimizada), detecção de formato, dedup, parcelas
- [x] 4. Cálculo do ciclo do cartão (`effective_date`) como função pura
- [x] 5. Motor de regras (`services/rule_engine.py`) + categorias/regras iniciais
- [x] 6. Endpoints: importar (prévia + confirmar), listar transações, desfazer importação
- [x] 7. Frontend: página Importar (upload, prévia com categorias editáveis, confirmar, histórico com desfazer) e lista de Transações (filtros de mês, conta e categoria) (branch `feat/import-ui`)
- [x] Correções de regras e busca: falsos positivos (BARBOSA, Mercado Livre, Uberlândia, SALGADO, nomes curtos em `known_people`), regex inválida, busca sem acento e com `%`/`_` literais, importações simultâneas, categoria vazia voltando aos relatórios, seed respeitando edições (branch `arena/claude`)
- [x] Contas pela interface: criar, editar (com recálculo opcional da data de caixa) e excluir (só sem lançamentos)
- [x] Correções antes de levar para a `main`: desfazer reaplicações só de trás para frente, escolha manual sempre gravada, prévia descartada ao trocar conta ou arquivo, textos do banco sem limite de tamanho (migração 0007)
- [x] Filtro de Transações por data de caixa (`basis=effective_date`, PR #21; parte da issue #8)
- [x] Regras pela interface (criar, editar, reordenar, ativar, excluir, testar antes de salvar) e "transformar correção em regra" na prévia
- [x] Reaplicar as regras ao histórico, com prévia, proteção do que o usuário escolheu e desfazer (`services/rule_runs.py`)
- [x] Frontend: testar o fluxo com a API real e as duas fixtures
- [x] Importador do extrato da conta Nubank em CSV (Pix, débito, entradas), com fixture anonimizada, `external_id` na deduplicação, `Category.kind`, `bank_type` e `note` (branch `feat/account-statement-importer`)
- [ ] UI: fila "A confirmar" com ações Renda / Repasse / Reembolso, e a lista de pessoas conhecidas editável (hoje só em `data/seed.json`)
- [x] Abater do gasto da categoria os reembolsos marcados pelo banco (PR #23)
- [x] Pagamento de fatura do extrato ligado ao cartão por `transfer_pair_id`, com confirmação (`services/bill_links.py`, tela `/faturas`, PR #24)
- [ ] Ligar o boleto ao Banco Inter ao cartão Inter, quando o importer do Inter existir

Regras no histórico, contas, relatório CSV e correções de regras e busca entraram pela PR #4.

## Fase 2: dashboard e metas

- [x] UI do dashboard com dados mockados (branch `feat/dashboard-ui`): bento, seletor de cartão e tema por cartão
- [x] Endpoint do dashboard (`GET /dashboard`), troca do mock por TanStack Query, escolha do mês e visão por data da compra ou de caixa
- [x] Relatório mensal na tela com download em CSV protegido contra fórmula de planilha (`services/report.py`)
- [x] Gráficos fiéis aos dados: curvas sem valores inventados e radar sem meses futuros (`lib/chart-paths.ts`)
- [x] Modo demo com dados fictícios em banco separado (`app/demo.py`, issue #5)
- [x] Texto de comparação correto em mês encerrado (issue #9)
- [x] Testes de ponta a ponta com Playwright, também no CI (`frontend/e2e/`, issue #10)
- [x] README de portfólio, com capturas do modo demo e diagramas de arquitetura e de dados (issue #11)
- [ ] Desenhar no dashboard o que ainda vai cair (parcelas futuras; ver Fase 3)
- [x] Metas com progresso e histórico: limite por categoria ou do mês e meta de aporte (`services/goals.py`, tela `/metas`, PR #25)
- [x] Importar o plano anual de uma planilha `.xlsx` como metas, com prévia e desfazer (`services/plan_imports.py`, issue #63)
- [ ] Rodar `app.plan_check` na planilha original (a leitura só foi testada com a versão fictícia)
- [x] Criar categorias pela interface (issue #64, tela `/categorias`, spec 0064)
- [ ] Plano do ano seguinte numa meta que já existe (em aberto na spec 0063; decidir antes de janeiro de 2028)

## Fase 3: importers do Inter, gastos fixos, parcelas futuras, transferências internas

- [x] Parcelas futuras: `GET /installments` e tela `/parcelas` (`services/installments.py`, issue #6)
- [ ] Confirmar com uma fatura real qual data o Nubank põe nas parcelas 2+ (afeta o `effective_date`)
- [ ] Importer do Banco Inter, conta e cartão (issue #14, aguarda CSV de exemplo)
- [x] Gastos fixos fora da fatura: tela `/gastos-fixos`, marcação de pago e lançamento sugerido (issue #12, PR #35)
- [ ] Importação de lançamentos em planilhas .xlsx (openpyxl), com mapeamento de colunas na prévia
- [ ] Regras de categorização por nome do destinatário do Pix

## Fase 4: investimentos com CDI, IR e projeção de reserva

- [x] Caixinhas atreladas ao CDI, com aportes e resgates ligados ao extrato e rendimento bruto e líquido de IOF e IR (`services/yields.py`, tela `/investimentos`, issue #13, PR #41)
- [ ] Conferir com um resgate real se "Resgate RDB" é o valor líquido, e comparar o saldo estimado com o de uma caixinha real
- [ ] Projeção de reserva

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

Nada começou. O modelo só é chamado pelo backend e recebe o mínimo de dados necessário.

- [ ] SDK oficial da Anthropic no backend, com chave e modelo no `backend/.env`
- [ ] Sugerir categoria para os lançamentos que caíram em `Outros`, com confirmação do usuário
- [ ] Resumo do mês
- [ ] Perguntas sobre os gastos via *tool use*: o modelo chama funções do backend, sem receber o banco inteiro

## Fase 7: deploy (Docker, Postgres, autenticação, domínio)

- [x] Docker Compose com Postgres, API, front, healthchecks e `/ready`
- [x] CI no GitHub Actions: testes nos dois bancos, lint, tipos, build, migrações e Compose
- [x] Check único `CI Success`, título e branch do PR, barreira contra dados reais, CodeQL, Dependabot e release por tag (PRs #26, #30, #31)
- [x] Backup e restauração do banco (`python -m app.backup`, spec 0015)
- [x] Subir o app com um comando (`scripts/start.ps1`, #78)
- [x] Backup automático do SQLite, com retenção e tarefa diária (#79)
- [ ] Autenticação, HTTPS e domínio
  - [x] Login, parte 1: usuário, sessões, limite de tentativas e `/auth/*` (spec 0015)
  - [x] Sessão de 30 dias em aparelho de confiança (spec 0110, #110)
  - [x] Login, parte 2: bloquear as outras rotas, `Origin`/`Host`/CORS, tela, demo, e2e, Compose e nginx

## Finanças enxuta (spec 0140, #140)

- [x] Quatro seções, engrenagem, redirecionamentos, regras dentro de Categorias e Compromissos
- [x] Início, Para revisar, análise e filtros de Lançamentos

## Nutrição (módulo à parte, spec 0104, #104)

- [x] Banco e API
- [ ] Módulos com uso sem servidor
- [ ] Registro de refeição: Hoje e Favoritos
- [ ] Histórico

## Treinos (módulo à parte, spec 0101, #101)

- [x] Progresso no demo: nível, trilhas, rank e conquistas, só com dados fictícios (#141)
- [ ] Progresso de verdade: peso corporal e regras no backend
- [x] Banco e API (#116)
- [x] Registro no celular: Hoje, Fichas, musculação e atividade, rascunho no aparelho e fila de envio
- [x] Histórico, divisão semanal na tela, card de anéis e edição de treino antigo
- [ ] Cronometrar no iPhone o registro em até 10 s (spec 0101) e ver se o armazenamento local dura dias
- [ ] Abrir o app sem o servidor (service worker só da casca); ficou fora da primeira versão
