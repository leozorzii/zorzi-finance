# CLAUDE.md

Regras e contexto deste projeto para o Claude Code. Leia antes de qualquer tarefa.

## O projeto

App web pessoal de finanças, rodando **localmente** primeiro e depois publicado num domínio próprio.

Objetivos principais:

- Importar CSVs do **Nubank** (cartão e conta) e do **Banco Inter** (conta e cartão), analisar e categorizar.
- Dashboard de gastos por categoria, por dia e por mês, com comparação entre meses.
- **Metas**: limites por categoria (mensais ou semanais) e metas de poupança, com progresso visível.
- **Gastos fixos** fora da fatura (academia, plano de celular etc.), com marcação de pago.
- **Parcelas**: projetar o que ainda vai cair nas próximas faturas.
- **Investimentos**: Caixinhas do Nubank atreladas ao CDI, com rendimento bruto e líquido de IR.
- No futuro, integração com a API do Claude (categorização, resumo do mês, perguntas sobre os gastos).

O dono do projeto é estudante e quer aprender com o código: prefira soluções claras e bem explicadas a soluções "espertas".

## Estrutura

A estrutura de pastas e o README já existem. **Leia o README e a árvore real do repositório antes de criar arquivos** e siga o que já está lá. Se algo deste arquivo divergir da estrutura existente, a estrutura existente vence: pergunte antes de reorganizar pastas.

Referência de organização:

```
backend/
  app/
    main.py
    models/       # entidades do banco
    schemas/      # Pydantic (entrada/saída da API)
    importers/    # um parser por formato de CSV
    services/     # regras de negócio: categorização, metas, parcelas, CDI
    routers/      # endpoints FastAPI
  tests/
    fixtures/     # CSVs de exemplo ANONIMIZADOS
frontend/
  src/
    pages/        # Dashboard, Transações, Metas, Investimentos, Importar
    components/
    lib/          # cliente da API, formatação
data/             # banco SQLite e CSVs reais (fora do git)
```

## Stack

**Backend:** Python 3.14 (instalado do python.org no Windows; o do uv deixa o login lento), FastAPI, SQLAlchemy 2 (síncrono, estilo Mapped[]), Alembic, openpyxl (só para ler o plano anual), Pydantic v2 para os schemas da API, pytest, ruff. Config via `pydantic-settings` (`backend/.env`).
**Banco:** SQLite em desenvolvimento, Postgres em produção. Nunca use recursos exclusivos do SQLite.
**Frontend:** Vite, React, TypeScript (strict), Tailwind, shadcn/ui, TanStack Query, Recharts, Vitest, Playwright (ponta a ponta).
**Gerenciador Python:** uv (se o projeto já usar outro, siga o existente).
**Ambiente de desenvolvimento:** Windows, terminal PowerShell. Comandos e caminhos devem funcionar no Windows (use `pathlib` no Python, nada de caminhos fixos com `/`).

Não adicione dependências novas sem perguntar. Se precisar de uma, explique por que e qual alternativa já existe na stack.

## Comandos

Ajuste esta seção quando os scripts reais forem criados.

```bash
# backend
cd backend
uv sync
uv run python -m app.auth create-user                   # o usuário do app, uma vez só
uv run uvicorn app.main:app --reload --reload-dir app --no-proxy-headers   # API em http://localhost:8000
# (use uvicorn, não `fastapi dev`: ele vigia o projeto todo, incluindo .venv e data/, e o reload trava)
uv run pytest
uv run ruff check . && uv run ruff format .
uv run alembic upgrade head
uv run alembic check                # os modelos e as migrações batem?
uv run python -m app.plan_check CAMINHO.xlsx   # confere a planilha do plano anual, sem mostrar valores
# os testes também precisam passar no Postgres: defina TEST_DATABASE_URL (nome do banco com "test") e rode o pytest

# frontend
cd frontend
npm install
npm run dev                        # http://localhost:5173
npm run test                       # rode no PowerShell: no Git Bash o Vitest falha ao carregar
npm run lint
npm run typecheck                  # não use `npx tsc --noEmit`: o tsconfig raiz não tem arquivos, então ele não checa nada
npm run build
npm run e2e                        # Playwright; na primeira vez: npx playwright install chromium

# subir o app para usar (API + front compilado); -Tailscale liga o `tailscale serve`, nunca o funnel
.\scripts\start.ps1

# backup com retenção (só apaga os auto-*.db); a tarefa diária do Windows usa o mesmo comando
cd backend
uv run python -m app.backup auto --keep 14
.\scripts\schedule-backup.ps1       # na raiz; -Remove desfaz

# modo demo (dados fictícios, banco separado)
cd backend
uv run python -m app.demo --serve  # API na 8010; no front, $env:API_PROXY_TARGET = "http://localhost:8010"
# para ver as telas fictícias, no front da demo: $env:VITE_DEMO_MOCKS = "1"

# tudo em contêineres, com Postgres (copie .env.example para .env antes)
docker compose up --build
```

**Antes de dizer que uma tarefa terminou:** rode testes, lint e checagem de tipos da parte que você mexeu, e corrija o que falhar.

## Regras de dinheiro e datas (críticas)

- **Nunca use `float` para dinheiro.** Python: `Decimal`. Banco: `NUMERIC(12, 2)`. API: valores como string decimal (`"144.90"`). Front: converta só para exibir.
- Exiba sempre em pt-BR: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })` → `R$ 1.108,96`.
- **Convenção de sinal:** no banco, `valor < 0` é saída e `valor > 0` é entrada. Cada importer normaliza para essa convenção (no CSV do cartão Nubank, compra vem positiva e deve virar negativa).
- Datas como `date` (sem hora) para lançamentos; fuso `America/Sao_Paulo` quando houver hora.
- Data da compra ≠ data em que o dinheiro sai. Toda transação tem `date` (data do lançamento) e `effective_date` (data de caixa). Em conta corrente as duas são iguais; no cartão, `effective_date` é o **vencimento da fatura** a que a compra pertence. Relatórios de fluxo de caixa usam `effective_date`.

## Modelo de dados (núcleo)

Convenções: chave primária **UUID** (`sqlalchemy.Uuid`, funciona em SQLite e Postgres); valores em `Numeric(12, 2)`; Alembic com `render_as_batch=True` (SQLite não faz ALTER completo); SQLite com `PRAGMA foreign_keys=ON`; `effective_date` é preenchida explicitamente pelo serviço (sem hook automático); checagens de integridade (tipo, sinal×tipo, dias do cartão) ficam como `CheckConstraint` no banco.

**Transaction**, além de conta, categoria, descrição, valor e datas:

- `type`: `debit` ou `credit`; `source`: `csv`, `manual` (e futuramente outros).
- `raw_data` (JSON): a linha original do arquivo, para depurar e reprocessar parsers.
- `import_id` → **ImportLog**: cada importação é registrada (arquivo, formato, conta, data, quantidade) e pode ser **desfeita inteira**.
- `transfer_pair_id`: liga as duas pontas de uma transferência entre contas do usuário.
- Parcelas: `installment_number`, `total_installments`, `installment_purchase_date`.
- `exclude_from_reports`: lançamento fica salvo mas fora de dashboard e metas.
- `dedup_hash`: único por conta. Se o arquivo traz um identificador por lançamento, ele vai em `external_id` e é a base do hash (conta + `external_id`); senão vale conta + data + descrição normalizada + valor + ordem de ocorrência.
- **Dado original é intocável:** `description` guarda o que o banco mandou (vazia se vier vazia; no cartão, o sufixo `- Parcela x/y` sai para os campos de parcela e a linha original fica em `raw_data`) e `bank_type` guarda o tipo do lançamento segundo o banco (ex.: "Compra no débito", "Pagamento de fatura"). A UI mostra `bank_type` quando `description` está vazia. `note` é a anotação do usuário, editável (`PATCH /transactions/{id}/note`), separada do original. `description`, `bank_type` e `external_id` são `Text` (sem limite): nunca truncar nem limitar o tamanho do que o banco mandou.

**Account** de cartão guarda `closing_day` e `due_day`, usados para calcular o ciclo da fatura e o `effective_date`.

**Category** tem `seed_key` (nome original da categoria padrão; **é por ele, nunca pelo nome, que o código acha uma categoria padrão**, porque o usuário pode renomeá-la) e `name_key` (nome sem acento e sem caixa, único). Tela `/categorias`, que também tem as regras (`services/categories.py`, `docs/specs/0064-categorias-pela-interface.md`): cria só categoria de gasto; nome e cor mudam, o `kind` não; exclui só categoria do usuário que nada usa (lançamento, regra, meta, gasto fixo ou reaplicação).

**Category** tem `kind`: `expense`, `income`, `transfer`, `investment` ou `pending`. Lançamentos em categoria `transfer`, `investment` ou `pending` ficam **automaticamente** fora dos relatórios (`exclude_from_reports`), na importação e ao trocar a categoria (`PATCH /transactions/{id}/category` recalcula). Categorias padrão: Transferência interna, Repasse (transfer), Investimento, A confirmar (pending), Renda (income), Delivery e as demais de gasto.

**Rule** tem `seed_key` (liga a regra padrão ao seed, mesmo renomeada), `seed_signature`, `priority_edited` e `deleted_at` (regra padrão excluída fica marcada, para o seed não a recriar). **RuleRun** e **RuleRunChange** guardam cada reaplicação de regras ao histórico, para desfazer.

**Transaction** também tem `category_chosen_by_user` (`true` = escolhida à mão; `false` = veio de regra; `null` = lançamento anterior a esse campo, origem desconhecida) e `search_text` (descrição, tipo e nota sem acento e em maiúsculas, preenchido pelo modelo; é nele que a busca procura, igual nos dois bancos).

**Goal** (com **GoalVersion**, o valor por vigência; ver Metas) já existe. **FixedExpense** (ver Gastos fixos), **Investment** e **InvestmentMovement** (aportes e resgates; ver Investimentos) completam o modelo.

## Importação de CSV

Fluxo: **upload → detectar formato → parser → normalizar → deduplicar → categorizar → prévia → confirmar**. Nada é salvo antes da confirmação do usuário.

- Um arquivo por formato em `importers/`, todos devolvendo a mesma estrutura normalizada (`ParsedTransaction` em `importers/base.py`). Parsers são funções puras sobre texto, usando o módulo `csv` da biblioteca padrão. Erros de arquivo (`ImportFileError`) têm mensagem em pt-BR com número da linha, nunca com descrição ou valor. `importers/detect.py` escolhe o parser pelo cabeçalho.
- Fixture `tests/fixtures/nubank_card_sample.csv` mantém as marcas públicas usadas pelas regras iniciais (Uber, 99, Spotify); todo o resto, valores e datas são fictícios.
- Detecção pelo cabeçalho/conteúdo, nunca pelo nome do arquivo. Formato desconhecido → erro claro, não chute.
- **Nubank cartão:** cabeçalho `date,title,amount`; datas `YYYY-MM-DD`; valores com **vírgula decimal entre aspas** (`"7,97"`) e às vezes com espaço após o sinal (`"- 821,85"`). Não faça `split(',')` ingênuo: use um parser de CSV de verdade.
- **Banco Inter:** formato ainda não confirmado. **Não invente o layout.** Peça um CSV de exemplo ao usuário e crie a fixture anonimizada a partir dele.
- **Deduplicação:** com `external_id` (extrato da conta Nubank), hash de (conta, `external_id`), então reimportar períodos que se sobrepõem não duplica; sem ele, hash de (conta, data, descrição normalizada, valor, ordem de ocorrência no mesmo dia). Reimportar o mesmo arquivo não pode duplicar nada.
- **Não são gastos:**
  - pagamento de fatura (ex.: `Pagamento recebido` no Nubank);
  - transferências entre contas do próprio usuário (ex.: Inter → Nubank). Marque como `transferencia_interna`.
  - aplicação e resgate em caixinha/investimento (ex.: "Aplicação RDB", "Resgate RDB"): marcar como movimento de investimento, fora de gastos e metas; na Fase 4 alimentam a parte de CDI.
- **Nubank extrato da conta (CSV):** cabeçalho `Data,Valor,Identificador,Descrição`; datas `DD/MM/AAAA`; valor já com sinal e ponto decimal (`-9.00`); `Identificador` é um UUID único por lançamento (vira `external_id`); `Descrição` é `Tipo - detalhe` (ou só `Tipo`, como em `Pagamento de fatura`, `Aplicação RDB`, `Resgate RDB`). Divide-se no primeiro ` - `. Só CSV: PDF não é suportado. Fixture anonimizada: `tests/fixtures/nubank_statement_sample.csv` com o gabarito em `nubank_statement_expected.csv`.
- **Extrato de conta** (Nubank/Inter) tem entradas e saídas (salário, Pix recebido, reembolsos), seguindo a mesma convenção de sinal: saída `< 0`, entrada `> 0`. Entrada não é "gasto negativo": relatórios de gastos só somam saídas que não estejam excluídas; a única entrada que abate gasto é o reembolso marcado pelo banco (ver Dashboard).
- **Parcelas:** títulos como `Loja - Parcela 3/4` geram registro de parcela (atual, total, valor) e projeção das restantes (ver a seção Parcelas). `installment_purchase_date` fica vazio na importação.
- **API de importação** (sem estado no servidor): `POST /imports/preview` (arquivo + conta; não grava nada) e `POST /imports` (reenvia o mesmo arquivo + `category_overrides` com as correções feitas na prévia). Tudo ou nada; linhas já existentes são puladas. `category_overrides` leva **toda** escolha feita à mão, mesmo igual à sugestão (é o que grava `category_chosen_by_user = true`). Na tela, a prévia vale só para a conta e o arquivo que a geraram: trocar qualquer um a descarta, e respostas atrasadas são ignoradas. `DELETE /imports/{id}` desfaz o lote. O formato do arquivo precisa combinar com o tipo da conta (cartão × conta corrente).
- **Pagamento de fatura ↔ cartão** (`services/bill_links.py`): o app sugere o par (mesmo banco, mesmo valor, até 5 dias de diferença) e **só liga com confirmação**; com mais de um candidato o usuário escolhe. O par é um `transfer_pair_id` novo, igual nas duas linhas, sem FK: desfazer a importação de um lado solta o outro. Pagamento de fatura fica fora dos relatórios com ou sem par.
- **Ciclo do cartão** (`services/card_cycle.py`): compra feita no dia do fechamento já entra na próxima fatura; vence no primeiro `due_day` depois do fechamento; dias 29–31 viram o último dia do mês. Se o banco usar outra convenção, ajuste só esse arquivo.
- Categorias e regras iniciais vêm de `app/seed.py`, aplicado de forma idempotente na inicialização da API (e nos testes, explicitamente). Todo lançamento sai com uma categoria nomeada: sem regra vai para `Outros` (entrada em conta corrente sem regra vai para `Renda`); pagamento de fatura vai para `Transferência interna` e fica com `exclude_from_reports`. Não existe etapa de revisão: assume-se que o banco manda os dados certos, e o usuário só ajusta categoria se quiser. Pessoas conhecidas (ex.: familiares) ficam em `data/seed.json` (`{"known_people": ["NOME"]}`, fora do git) e uma regra as manda para `A confirmar` até o usuário decidir se é Renda, Repasse etc.
- **Excluir conta** só sem lançamentos e sem importações (409 caso contrário): primeiro se desfazem as importações. **Mudar os dias do cartão** pergunta se o `effective_date` do que já foi importado deve ser refeito. O tipo da conta não muda depois que ela tem lançamentos.
- **Importações simultâneas** do mesmo arquivo: a segunda refaz a conta uma vez e pula o que já entrou; se ainda assim conflitar, 409 em pt-BR, nunca 500.
- **Valores:** todo parser usa `importers/money.py` (formato estrito, até 2 casas, nunca zero, até o limite de
  `NUMERIC(12, 2)`); na dúvida o arquivo é recusado, sem arredondar nem interpretar (`docs/specs/0091-valores-na-importacao.md`).
- **Arquivo malformado:** todo parser lê o CSV por `importers/rows.py` e confere as datas com `check_date`; erro é
  sempre 422 com a linha. `Identificador` repetido no mesmo extrato recusa o arquivo (`docs/specs/0092-arquivos-malformados.md`).
- Toda regra nova de parser começa com um **teste usando fixture** (TDD).
- Ao confirmar, crie o `ImportLog` e associe todas as transações a ele. Desfazer = apagar as transações daquele `import_id`.

Hoje **não há detecção automática** de transferências entre contas (`transfer_pair_id` só é preenchido pela ligação da fatura, confirmada pelo usuário): ficam fora o pagamento de fatura, RDB, o boleto ao Banco Inter e o que for categorizado como transferência.

## Parcelas

- `services/installments.py` calcula a projeção a cada consulta (`GET /installments`, em `/compromissos?ver=parcelas`): **nada é gravado**, e ela não entra no dashboard, no gasto realizado nem no CSV.
- A fatura de cada linha é a do **arquivo importado** (mês de fechamento da maioria das compras à vista). Arquivo que junta várias faturas usa a data de cada linha.
- Mesma compra = cartão + nome + total de parcelas + mês da 1ª, com até 1 centavo de diferença por parcela.
- Projeta só depois da maior parcela importada; data que não permite saber a fatura marca a previsão como `ambiguous` (avisar em vez de adivinhar).
- **Data da parcela:** o app supõe que o Nubank data cada parcela no mês da cobrança. O dono acredita que é assim, mas nenhuma fatura real confirmou. Se o arquivo repetir a data da compra, o `effective_date` das parcelas 2+ está errado.

## Modo demo

- `python -m app.demo [--serve] [--db arquivo] [--port n]`; padrão: `backend/demo.db` e porta **8010** (nunca a 8000 do app real).
- **Falha fechada:** recusa qualquer caminho em `data/` e arquivo existente cujas contas não sejam as da demo.
- Cria o usuário `demo` com uma frase fictícia mostrada no terminal, e usa outro nome de cookie.
- `DATABASE_URL` e `SEED_FILE` são trocados **antes** de qualquer import do app: mantenha os imports dentro das funções em `app/demo.py`.
- Os dados (`app/demo_data.py`) são inventados, determinísticos e entram por `confirm_import`. Capturas do README saem só da demo.

## Categorização

- Regras em tabela no banco, editáveis pela interface, avaliadas em ordem de prioridade. Cada regra tem **condições** e **ações** em JSON (ex.: `{"field": "description", "op": "contains", "value": "UBER"}` → `{"set_category": "<id>"}`).
- O **motor de regras é uma função pura** em `services/rule_engine.py`: recebe transação e regras, devolve o resultado. Sem acesso ao banco, para ser testado isoladamente.
- Comparação de texto normalizada: maiúsculas e sem acentos.
- Quando o usuário corrige a categoria de um lançamento na prévia, ofereça transformar a correção em regra.
- Condições aceitam os campos `description`, `bank_type` e `amount`; ação: `set_category`. Em `regex`, escreva o padrão sem acentos (o texto comparado já é normalizado).
- Regras iniciais (o seed as acha por `Rule.seed_key` e as realinha a cada inicialização, exceto as que o usuário editou, reconhecidas por `Rule.seed_signature`):
  - `^(APLICACAO|RESGATE) RDB` no `bank_type` → Investimento
  - boleto cujo beneficiário é exatamente `BANCO INTER S A` → Transferência interna (provável fatura do cartão Inter; não casa com Pix recebido do Inter)
  - as regras de loja não valem para Pix recebido (condição extra em `bank_type`), e palavras curtas usam `\b` para não casar no meio de outra (BARBOSA não é barbearia, Uberlândia não é Uber). Todo falso positivo corrigido ganha um caso em `tests/test_default_rules.py`
  - `\bUBER(TRIP|RIDES?|BR)?\b|^99 TECNOLOGIA` → Transporte por app
  - `^99 FOOD|ifood|^IFD\*` → Delivery
  - barbearia, barbeiro, barber shop etc. (nunca só `barb`) → Barbearia
  - `spotify|netflix|youtube|disney|deezer` → Assinaturas
  - `CANTINA|RESTAURANTE|PADARIA|…` → Alimentação; `FARMACIA|LABORATORIO|ODONTO|SAUDE|ACADEMIA|…` → Saúde; `UNIVERSIDADE|ESCOLA|…` → Educação; `BAR|LOUNGE|CLUBE|…` → Lazer; `MARKETPLACE|STRIPE|TIKTOK|…` → Compras online; Pix enviado a pessoa (`(Transferência enviada)` ou CPF mascarado, só saídas) → Pix para pessoas
  - sem regra → `Outros`

- **Regra inválida** (regex que não compila, categoria inexistente) é recusada ao salvar (422) e, se já estiver no banco, é ignorada com aviso na prévia e na tela Categorias: uma regra quebrada nunca derruba a importação. Regex cara demais conta como inválida: `services/regex_cost.py` calcula o teto de caminhos sem executar, e a regex só lê os primeiros 300 caracteres (`docs/specs/0093-limite-das-regex.md`).
- **Reaplicar ao histórico** (`services/rule_runs.py`): mudar uma regra não altera o que já foi importado. O usuário vê a prévia, escolhe e pode desfazer. Nunca se propõe mexer em `category_chosen_by_user = true`; o servidor confere de novo cada mudança e recusa (409) uma prévia velha. Aplicar, desfazer e trocar a categoria à mão reservam as linhas antes de ler (`services/write_locks.py`), porque o SQLite ignora `FOR UPDATE`. Desfazer é de trás para frente: se algum lançamento do lote aparece num lote mais novo ainda não desfeito, responde 409 dizendo qual desfazer antes. A importação e a reaplicação usam a mesma função, `services/categorization.py::categorize`.
- Pagamento de fatura fica fora dos relatórios em qualquer categoria (`services/reports_scope.py`), senão a compra contaria duas vezes.

## Dashboard

- `GET /dashboard?bank=all|nubank|inter&month=AAAA-MM&basis=date|effective_date`, em `services/dashboard.py`: uma consulta soma por dia, categoria e instituição em **centavos inteiros** (o SQLite somaria `NUMERIC` como float) e o resto é função pura.
- Gasto = `amount < 0`, não excluído, categoria `expense` ou nenhuma.
- **Reembolso abate o gasto** (nada é gravado, é calculado na consulta): entrada não excluída, `bank_type` começando com "Reembolso recebido" e categoria `expense`, no mês em que o dinheiro voltou. Pix recebido comum, reembolso em Renda, sem categoria ou crédito de cartão (sem `bank_type`) não abatem. `apply_refunds` distribui cada um sobre os gastos da mesma **instituição, categoria e mês** (do dia do reembolso para trás, depois os posteriores), sem nunca ficar negativo; o excedente não abate nada. Painel: `total`/`values` são líquidos, com `gross` e `refunds` (parte aplicada) no mês e `month_gross`/`month_refunds` por categoria. No CSV o reembolso é uma linha negativa com a parte aplicada. A categoria vem das regras (lojas) ou da correção do usuário; não há casamento automático com a compra original.
- "Hoje" vem de `services/clock.py` (`America/Sao_Paulo`), dependência que os testes trocam. Mês corrente: até hoje, comparado com os mesmos dias do mês anterior. Mês encerrado: inteiro contra inteiro. Na visão de caixa o mês corrente entra inteiro, porque os vencimentos já são conhecidos.
- "Semana" são os 7 dias que terminam no dia de referência. Base zero → variação `null`, nunca infinito.
- Contas de instituição `other` entram em "Todos" como "Outras contas". Cada categoria é o seu próprio grupo no treemap, com a cor dela.
- **Relatório mensal:** `GET /reports/monthly.csv` (mesmos parâmetros do dashboard), em `services/report.py`. Usa os mesmos `spending_conditions`, `refund_conditions` e `apply_refunds` do dashboard, então a soma do arquivo é o total líquido da tela. CSV com `;`, vírgula decimal e BOM; todo texto passa por `spreadsheet_text`, que impede fórmula ao abrir na planilha.

## Metas

- Tipos: limite por categoria (semanal ou mensal), limite total do mês, meta de poupança/aporte.
- Progresso = gasto do período ÷ limite. Estados visuais: ok (< 80%), atenção (80–100%), estourou (> 100%).
- Guardar histórico mensal para mostrar se cada meta foi batida.
- Os valores iniciais das metas são pessoais: ficam em `data/seed.json` (fora do git), nunca no código. Formato na docstring de `app/seed.py`; cada meta é criada uma vez só (encerrar na tela não faz o seed recriar).
- **Vigência:** o valor fica em `goal_versions` (`starts_on` = dia 1 ou segunda-feira). Mudar vale do período atual em diante (ou de `starts_on`, apagando versões posteriores); encerrar grava uma versão sem valor, e o histórico continua.
- **Realizado** (`services/goals.py`) é calculado na leitura, nunca gravado. Limites usam o gasto líquido do dashboard pela data da compra. Aporte = aplicações menos resgates nas categorias `investment`; estados `pending`/`reached`.
- Semana de segunda a domingo. Ao escolher um mês passado, a meta semanal mostra a última semana cuja segunda cai nele; no mês atual, a semana de hoje. Histórico: os 6 períodos anteriores.
- Total do mês e aporte são só mensais.
- **Encerrada** (`is_ended`) é a meta que não vale hoje **nem vai valer depois**. A última versão vazia não basta: o plano anual já nasce com o fim marcado.
- Toda gravação numa meta existente passa por `lock_goal` (escreve antes de ler), para não cruzar com o desfazer de um plano. `new_goal` monta sem confirmar; quem chama confirma.
- Mudar ou encerrar uma meta com versões futuras as apaga; a tela avisa antes.

### Plano anual (`.xlsx`)

Regras completas em `docs/specs/0063-importar-plano-anual.md`.

- `importers/annual_plan.py` (puro, `openpyxl`) lê só a aba `ANUAL`, acha as linhas pelos rótulos e confere subtotais e total **antes** de arredondar. O app **não calcula fórmulas**: sem resultado guardado é erro 422 com a coordenada, nunca zero.
- `services/plan_imports.py`: `allocate` faz a conta da prévia **e** da gravação. Uma meta mensal por destino, todas na mesma transação; o plano vale só para o ano dele e **nunca altera meta existente**, nem encerrada (409).
- Arquivo malfeito não pode travar o app: corpo limitado antes de o formulário ser lido (`core/body_limit.py`), tetos de texto nos nomes e grupos, e o openpyxl só lê os resultados (quais células são fórmula sai da conferência do XML, sem expandir fórmulas).
- Toda linha com valor precisa de destino (categoria, `saving` ou `skip`); o que fica de fora aparece na prévia.
- `plan_import_goals.versions` guarda a cópia das versões criadas: desfazer apaga só as metas ainda iguais a ela.
- `uv run python -m app.plan_check CAMINHO` confere a planilha real sem gravar: mostra só `OK` ou o erro (com a coordenada, quando houver), **nunca nome nem valor**.
- Nenhum `.xlsx` entra no git: os testes geram o deles com `tests/plan_workbook.py`.

## Gastos fixos

- Despesas que se repetem **fora da fatura** (`services/fixed_expenses.py`, em `/compromissos`). A recorrência tem nome e categoria de gasto (valem para todos os meses); valor previsto e dia de vencimento ficam em `fixed_expense_versions` (`starts_on` = dia 1), com a mesma vigência das metas: mudar vale do mês atual em diante (ou de `starts_on`), encerrar grava uma versão sem valor, a partir do primeiro mês ainda não pago. Renomear sem mudar valor nem vencimento não mexe nas versões.
- **Ocorrências não são gravadas**: saem da versão vigente no mês. Estados `expected`/`overdue` (só depois do vencimento)/`paid`. Dia 29–31 em mês curto vence no último dia.
- Só o pagamento é gravado (`fixed_expense_payments`, com cópia do valor). Marcar como pago **nunca cria lançamento**; o gasto realizado continua vindo só dos importados, então nada conta em dobro.
- **Lançamento vinculado**: sugerido e confirmado pelo usuário. Candidatos: saída de **conta corrente** (cartão é fatura), categoria de gasto, sem categoria ou "A confirmar", até 10 dias do vencimento e 20% do valor previsto; nome e categoria só ordenam. Um lançamento paga no máximo uma ocorrência (único no banco).
- **Desfazer a importação** apaga o lançamento e, por `ON DELETE CASCADE`, o pagamento vinculado: o mês volta a ficar em aberto. Pagamentos marcados sem lançamento ficam.

## Treinos

Regras completas em `docs/specs/0101-treinos.md`. Telas: Hoje (`/treinos`, com o registro e os anéis),
Histórico, Fichas e Semana.

- **Progresso** (`/treinos/progresso`, XP, nível, trilhas, rank e conquistas) é só mock: `mocks/training/progress*`,
  com as duas travas; o item de menu vem de `TRAINING_SECTIONS` (`mocks/registry.ts`). As regras são puras e testadas
  (`progress.ts`) e seguem a spec 0101; quando ligadas aos treinos de verdade, mudam para `lib/` ou para o backend.
- Os números dos anéis são da função pura `lib/workout-rings.ts` (semana do servidor + rascunhos); as cores são os
  tokens `--training-*` do `index.css`, nunca hex no componente.
- Corrigir ou excluir um treino antigo é direto no servidor (`workout-editor.tsx`), sem rascunho nem fila. Treino
  que ainda tem rascunho no aparelho só é corrigido no registro, para as duas edições não se atropelarem.

- `lib/training-store.ts` é o **único** que mexe no `localStorage` dos treinos (rascunho por chave, cópia de
  `start-data`, `device_id`/`device_seq`), sempre relendo antes de gravar (outra aba). `lib/training-queue.ts`
  envia; nenhuma resposta apaga rascunho sem a pessoa pedir, fora o sucesso. Pedidos de treino e `/auth/me`
  desistem em 8 s.
- Sem o servidor, só `/treinos...` continua visível (`AuthGate`, que por isso fica dentro do `BrowserRouter`).
  Um 401 não apaga rascunhos; só o "Sair" apaga, depois de o logout dar certo.
- Os treinos usam as cores do app; `<html data-module="training">` só fixa o destaque menta, qualquer que seja o cartão (blocos no `index.css`, conferidos pelo contraste).

- `models/workout.py`, `services/workouts.py` (o que foi feito), `services/workout_plan.py` (exercícios, fichas,
  semana), `routers/workouts.py`. O módulo **não importa serviço de finanças** (e vice-versa).
- `PUT /workouts/{id}` recebe o treino **inteiro**, com id criado no aparelho. Do mesmo `device_id` vale o maior
  `device_seq`; de outro, só com a `base_version` atual (senão 409). Excluir grava uma marca em
  `deleted_workouts` (410 no reenvio). Gravar e excluir passam por `workouts.write_lock`.
- Instantes são convertidos para UTC **antes** de gravar (o SQLite perde o fuso).
- Exercício nunca é apagado, só arquivado. O treino guarda cópia do nome da ficha: mudar ou excluir a ficha não
  muda o histórico.
- A divisão semanal não tem vigência e nasce vazia; a da demo está em `app/demo_workouts.py`.

## Nutrição

Regras completas em `docs/specs/0104-nutricao.md`. Por enquanto só banco e API, sem tela.

- `models/meal.py`, `services/meals.py`, `routers/nutrition.py` (`/nutrition/*`). O módulo **não importa serviço
  de finanças nem de treinos** (e vice-versa).
- `PUT /nutrition/meals/{id}` recebe a refeição **inteira**, com id criado no aparelho, e o mesmo protocolo dos
  treinos (`device_id`, `device_seq`, `base_version`): outro aparelho atrasado recebe 409 com a guardada (#153), e a maior
  sequência confirmada de cada aparelho fica em `meal_device_seqs`, inclusive quando o conteúdo é igual (#172).
  Favorito também tem `version`, e o `PUT` dele leva `base_version`. Excluir grava uma marca em
  `deleted_meals` (410 no reenvio). Gravar e excluir passam por `meals.write_lock`.
- Calorias e proteína são opcionais, e **zero é diferente de vazio**. Não há meta diária.
- A refeição copia os valores do favorito (sem ligação). Só uma refeição **nova** atualiza o `last_used_at`.
- `recent` devolve até 6 textos: a tela tira o que aparece em "Ontem" e mostra 5.
- O 422 não devolve o que foi enviado, e o texto das refeições nunca vai para log.
- A demo (`app/demo_meals.py`) deriva id e conteúdo só do dia e do horário, para recarregar não conflitar.

## Investimentos (CDI)

- **Taxas** (`services/cdi_rates.py`): API SGS do Banco Central, série **12** (CDI % a.d., é a que capitaliza) e **4389** (% a.a., base 252, só para exibir). Ficam em cache (`cdi_rates`); só as datas que faltam são pedidas (`cdi_coverage` guarda desde quando; o fim é a última taxa recebida, nunca "hoje"). Janelas de no máximo 10 anos; HTTP 404 quer dizer "sem valores no período". Usa `urllib`, sem dependência nova. `CDI_FETCH_ENABLED=false` desliga a rede (demo e e2e); testes nunca usam rede.
- `GET /investments` só lê o cache; `POST /investments/rates/refresh` busca no Banco Central. A tela abre com o BC fora do ar e mostra até que data as taxas vão.
- **Cálculo** (`services/yields.py`, puro, `Decimal` com 34 dígitos): dia útil é o dia que tem taxa na série 12 (sem calendário de feriados); rende da aplicação (inclusive) ao resgate (exclusive). Arredonda só o dinheiro, meio para cima, por aporte; o líquido sai por subtração e os totais são a soma dos aportes.
- **IOF** sobre o rendimento, regressivo, do 1º ao 29º dia (Decreto 6.306/2007, anexo); zero do 30º em diante.
- **IR** sobre rendimento − IOF, por aporte, em dias corridos (Lei 11.033/2004):
  - até 180 dias: 22,5%
  - 181 a 360 dias: 20%
  - 361 a 720 dias: 17,5%
  - acima de 720 dias: 15%
- **Caixinhas** (`Investment`) e seus aportes e resgates (`InvestmentMovement`): os lançamentos RDB não dizem a caixinha nem o aporte, então o app só os lista como pendentes e o usuário confirma o vínculo (também dá para registrar à mão). Desfazer a importação apaga o movimento ligado.
- **Resgate**: o valor é o que caiu na conta (líquido) e consome os aportes mais antigos primeiro (FIFO); no parcial sai a mesma fração do principal. O consumo não é gravado, é recalculado na leitura. Se passar do saldo estimado, zera os aportes e mostra a diferença; "Zerou a caixinha" consome tudo, menos o aporte do mesmo dia registrado depois do resgate, quando há outro anterior para consumir (lançamentos não têm hora; desempata a ordem de registro).
- Mudar o percentual do CDI recalcula a caixinha desde o primeiro aporte.
- Mostre sempre bruto **e** líquido, e deixe claro que é uma estimativa.

## Login

Regras completas em `docs/specs/0015-login.md`.

- **Rotas negadas por padrão** por `core/gate.py` (ASGI, antes de ler o corpo); públicas só `POST /auth/login`, `/health` e `/ready`. Ele também recusa gravação com `Origin` fora de `APP_ORIGINS` ou `Sec-Fetch-Site: cross-site`. `create_app` monta Host, CORS (vazio por padrão, sem `*`), `no-store` e `/docs` só com `DEBUG`.
- **Aparelho de confiança** (`docs/specs/0110-aparelho-de-confianca.md`): marcado no login (nasce desmarcado), a
  sessão vale 30 dias desde o login, sem limite de inatividade; sem ele, 12 h sem uso ou 7 dias. Sair de todos,
  troca e redefinição de senha e restauração encerram também as confiáveis.
- `GET /auth/me` **não renova a sessão** (`PASSIVE_ROUTES`): o front pergunta a cada minuto e ao voltar o foco. Sem resposta, os dados saem da tela; sair avisa as outras abas pelo evento `storage`; respostas que chegam depois de sair são descartadas.
- Um `logout` processado antes de a troca de senha gravar impede a sessão nova (a troca confere, depois do scrypt, se a atual ainda existe), e o botão "Sair" fica desabilitado durante a troca.
- A demo recusa caminho com `%` ou `?` (o SQLAlchemy abriria outro arquivo).
- Uvicorn **sempre** com `--no-proxy-headers` (na demo, `proxy_headers=False`): o IP vem de `X-Real-IP` só com `TRUST_PROXY`.
- No `start.ps1`, o proxy do `vite preview` (`frontend/preview-server.ts`) envia `X-Real-IP` e o script liga `TRUST_PROXY`; os cabeçalhos de segurança dele são os do `nginx.conf` (há teste). A API continua escutando só em `127.0.0.1`.
- A API não publica porta no Compose; o nginx manda CSP, então **não ponha script embutido no `index.html`** (use `public/`).
- Testes: a fixture `client` já entra logada; `anonymous_client` não. O middleware usa `app.state.session_factory` e `app.state.clock` (troque com `monkeypatch.setitem(app.state._state, ...)`). Cliente criado à mão precisa de `base_url=BASE_URL`.
- Front: `components/auth/auth-gate.tsx` só monta o app com sessão; um 401 de qualquer chamada (`lib/api.ts`) apaga o cache do TanStack Query. Toda chamada HTTP, inclusive download, passa por `lib/api.ts`.

- `routers/auth.py` (`/auth/*`, `def` para o scrypt não travar o servidor) usa `services/passwords.py`,
  `services/login_sessions.py` e `services/login_attempts.py`; os dois últimos não dependem do FastAPI.
- Usuário único (o banco garante, em `users.singleton`), criado por `python -m app.auth create-user`; `reset-password` apaga sessões e tentativas.
- A tentativa é gravada e confirmada **antes** de contar, sob um lock do processo (o app roda com um worker só): não troque a ordem, ou pedidos simultâneos furam o limite.
- Senha atual errada em `POST /auth/password` é **403**: 401 significa "sem sessão".
- Toda resposta da API leva `no-store`, e o 422 de `/auth`, de `/plan-imports` e de `/nutrition` não devolve o que foi enviado (`core/no_echo.py`): teria a senha ou os valores do plano.
- O custo do scrypt só muda nos testes (fixture `cheap_scrypt`); não o leia de variável de ambiente.

## Backup

- `app/backup.py` (SQLite, API de backup do `sqlite3`) e `app/backup_docker.py` (`--docker`: `pg_dump`/`pg_restore`
  dentro do contêiner `db`). Importe só `app.core.config`: nada de modelos nem da conexão do app.
- `create` copia o banco sem olhar o esquema, para funcionar **antes** de um upgrade.
- `restore` monta um banco à parte, roda `alembic upgrade head`, apaga `sessions` e `login_attempts` e só então
  troca o atual. Não restaure por cima do banco atual: tabelas que o backup antigo não tem sobrariam.
- Uma restauração por vez (`LOCK_FILE`); o atual fica travado na troca e a API é conferida de novo antes dela.
- A cópia de segurança sai do banco já fora de uso: no SQLite, com o lock; no Postgres, depois de renomeado.
- Só grava por cima de um banco que abre e reconhece; estragado ou estranho, o usuário move à mão. A saída do
  Docker nunca é repassada ao terminal (pode citar linhas com dados).
- Só as extensões `.db` e `.dump` (e os auxiliares do SQLite), que o `.gitignore` e o `check_private_files.py` cobrem.

## Testes

- `pytest` com banco **SQLite em memória** criado por fixture no `conftest.py`; cada teste começa com banco limpo.
- **Ponta a ponta** (`frontend/e2e/`, Playwright com Chromium): API real na porta 8012 e front na 5182 com SQLite temporário e `SEED_FILE` inexistente (`data/` não é usado), um worker, sem repetição, meses fixos (não depende de hoje). Cria o usuário antes da API e cada teste entra pela tela (`e2e/login.ts`; os demais passos repetidos ficam em `e2e/helpers.ts`). Job próprio no CI. O banco é um só para todos os arquivos: cada jornada apaga o que criou (meta e gasto fixo, que o app não exclui, são encerrados).
- A mesma suíte roda no Postgres com `TEST_DATABASE_URL`; o CI roda nos dois bancos, e o front no Node 22 e 24 (o ICU muda a formatação de números). Um job no Windows roda o backend (SQLite) e os testes dos scripts; os `.ps1` só são lidos, nunca executados, e os com acento precisam de BOM.
- Prefira lógica em funções puras (parsers, motor de regras, ciclo do cartão, CDI e IR) e teste-as sem banco.
- Fixtures de CSV em `tests/fixtures/`, sempre anonimizadas.

## Frontend e design

- O visual deve ser **diferente do padrão genérico de dashboard**. O usuário vai trazer referências do 21st.dev e de uma skill de design: quando houver referência, siga a referência.
- Componentes 21st.dev/shadcn vão em `components/ui/`. Ajuste tokens no tema do Tailwind, nada de cores soltas no meio dos componentes.
- Suporte a tema claro e escuro desde o início.
- Toda a interface em **português do Brasil**.
- Gráficos: a análise (`/analise`) usa o **Analytics Bento** (SVG próprio, de vasnev.art, em `components/ui/analytics-bento.tsx`), uma exceção deliberada ao Recharts; gráficos novos fora do bento usam Recharts. Sempre com tooltip formatado em R$ e estado vazio/carregando/erro.
- **Caminhos dos gráficos** (`lib/chart-paths.ts`, funções puras testadas): as curvas nunca passam dos valores (nada abaixo de zero, o acumulado não cai); o radar parte do zero e só liga meses com dado, sem desenhar meses futuros.
- **Paleta:** marinho `#12233d`, névoa `#eef2f6` e menta `#2ee6c5`, no app inteiro. A menta é só fundo de botão, progresso ou gráfico, **nunca texto nem linha fina no claro**; o botão (`--primary`) não muda com o cartão. Entrada e saída têm verde e vermelho próprios, o verde longe da menta.
- **Tema por cartão:** `BankThemeProvider` grava `data-bank="all|nubank|inter"` no `<html>`; o claro/escuro é a classe `dark`. Todas as cores vivem como variáveis em `src/index.css` (hex, em blocos `:root`, `.dark`, `[data-bank]`). `src/theme/contrast.test.ts` confere o contraste WCAG de cada par em todas as combinações: ao mexer em cor, rode os testes.
- **Uma ação principal por tela:** no máximo um botão `primaryButtonClass` à vista numa tela parada; ação de linha
  (marcar como pago, ligar, registrar movimento) e de bloco secundário usa `ghostButtonClass`. Um formulário aberto
  tem o próprio botão de confirmar. A seção atual não é marcada só por cor (traço e negrito no rodapé; de `md` a `xl`
  o nome do módulo aparece no topo).
- **Delta de gasto:** aumento = vermelho com seta para cima; queda = verde com seta para baixo (`deltaSemantics` em `lib/format.ts`).
- **Cores das categorias:** o backend manda `Category.color` como nome de token (`tag-1` a `tag-14`, ou `neutral`); o front pinta com `var(--tag-N)` e `var(--tag-N-ink)` (par fundo + texto, definido em `index.css` e conferido por `contrast.test.ts`). Categoria sem cor ganha uma etiqueta estável pelo nome (`lib/category-style.ts`). Nunca use hex solto nem a cor do cartão (`--cat-*`) para categorias. Em gráficos, a neutra é `--tag-neutral`.
- **Nome legível:** `lib/display-name.ts` tira CNPJ, agência e conta só para exibir; o texto original do banco nunca é alterado (fica no tooltip) e, se a descrição vier vazia, o nome é o tipo do lançamento (`bank_type`). Nada aparece sem nome nem sem categoria.
- **Busca:** a prévia de importação busca no cliente (nome, tipo, categoria, valor e data; sem acento; ignora números de CNPJ/conta) e filtra por categoria e movimento, mostrando totais de entradas e saídas para conferir com o banco. Transações busca no servidor (`q`, em descrição, tipo e nota).
- **Conta sugerida:** `lib/file-kind.ts` lê o cabeçalho do CSV e escolhe a conta do tipo certo (cartão ou conta corrente); o backend continua sendo quem valida.
- **Módulos** (`lib/modules.ts`, `components/modules/`): cada um tem id, ícone, prefixo de rota, seções do menu (`sections`, no máximo cinco, as mesmas na barra lateral e no rodapé; uma seção com várias páginas declara `tabs`) e as próprias rotas (páginas com `lazy`), e entra em `registry.ts` **só quando tiver telas de verdade** (exceção: os módulos fictícios, ver **Telas fictícias**). O módulo ativo sai do endereço; Finanças não tem prefixo e fica com o resto. Com um módulo só a troca de módulo não aparece. No backend, um módulo novo entra como arquivos próprios em cada camada e **não importa serviço de outro módulo**; compartilhados são `core/`, `services/clock.py` e o login.
- **Telas fictícias** (`src/mocks/`, spec 0131): módulo ou bloco só com dados inventados, visível apenas com as
  duas travas: front compilado com `VITE_DEMO_MOCKS=1` (desligado por padrão, nunca no `start.ps1` nem no Docker) e
  usuário `demo`. Módulos e blocos entram por `mocks/registry.ts` (e o par em `registry.off.ts`); um bloco
  numa tela de verdade segue `components/training/demo-blocks.tsx`. Todo um leva o selo
  `MockBadge`, não chama a API nem grava no aparelho. O CI recusa o pacote sem a variável que contenha o selo.
- **Estados das telas fictícias** (`mocks/scenario.tsx`): toda tela passa `empty` ao `MockPage` e mostra, por
  `?cenario=`, primeira visita, período sem registros, carregando, falha e sem conexão; nada é guardado.
- **Tela de início:** `public/manifest.json` e ícones, **sem service worker** (nenhuma resposta da API fica no aparelho). O nome é `lib/app-identity.ts`; `index.html` e o manifest repetem nome e cor de fundo, e `app-identity.test.ts` cobra que batam.
- **Rotas e dados da API:** `react-router` (`/`, `/analise`, `/revisar`, `/transacoes`, `/importar`, `/metas`, `/compromissos`, `/investimentos`, `/categorias`, `/contas`, `/senha`; a partir de `md` navega a barra lateral `components/app-sidebar.tsx` (só ícones até `xl`, largura em `--sidebar-w`; os módulos e, abaixo do ativo, as seções dele); no celular, a barra do rodapé `components/app-nav.tsx`, com as mesmas seções. A folha de módulos `module-switcher.tsx` é só do celular. Finanças (`docs/specs/0140-financas-enxuta.md`): Início (com `/analise` e `/revisar`), Lançamentos (Importar abre por botão), Planejar (abas Metas e Compromissos) e Investir; os Ajustes (Categorias com as regras, Contas, Senha) ficam em `settings` do módulo e abrem pela engrenagem do topo (`components/settings-link.tsx`). As abas são `components/section-tabs.tsx`. Endereço antigo (`/faturas`, `/gastos-fixos`, `/parcelas`, `/regras`) redireciona por `components/redirect.tsx`, sem perder a consulta. Endereço desconhecido mostra `components/not-found-page.tsx`, pela rota `*` de cada módulo) e TanStack Query nas páginas Importar e Transações. Chamadas HTTP só por `lib/api-client.ts` (usa `lib/api.ts`, que lança `ApiError` com a mensagem pt-BR do backend); chaves de cache em `lib/query-keys.ts`. No dev o Vite repassa `/api` para `http://localhost:8000` (sem CORS). O backend não tem filtro por mês: `lib/month-range.ts` converte o mês em `date_from`/`date_to`, e `GET /transactions` aceita `basis=date|effective_date` (padrão: data da compra), que vale para o período e a ordem; na tela é o mesmo `?visao=caixa` do painel (`lib/date-basis.ts`).
- **Página nova:** entra nas rotas do módulo (finanças: `components/modules/finance-routes.tsx`) com `lazy`, e no menu em `components/modules/finance.ts` (como seção ou aba de uma seção), antes da rota `*`; em `components/app-routes.tsx` ficam as abas, o `Suspense` e o `PageErrorBoundary`, que troca só a página por um aviso.
- **Testes de tela:** arquivos `.test.tsx` com `// @vitest-environment jsdom` na primeira linha, Testing Library e `fetch` mockado por `src/test/fetch-mock.ts`. Testes de lógica pura continuam em node.
- **Início e fila** (spec 0140): o Início (`pages/home-page.tsx`, blocos em `components/home/`) mostra gasto, "Para
  revisar", a vencer, metas em atenção e categorias; mês, banco e visão valem para o gasto e as categorias, metas e
  gastos fixos seguem só o mês. A fila é `hooks/use-review-queue.ts` (tela `/revisar`): lançamentos de categoria
  `pending`, um item por **pagamento** de fatura com sugestão, RDB sem caixinha e gasto fixo com lançamento sugerido
  (mês atual e anterior). Consulta que falha aparece como erro; nunca se diz "nada para revisar" sem ter olhado.
- **Dados do dashboard:** `hooks/use-dashboard.ts` (TanStack Query) → `lib/dashboard-api.ts`. Mês e visão ficam no endereço (`?mes=2026-11&visao=caixa`). `types/dashboard.ts` espelha `backend/app/schemas/dashboard.py`. Nos testes, use `test/dashboard-fixture.ts`.
- **Depois de mudar lançamentos**, chame `invalidateTransactionData` (`lib/query-keys.ts`): lista, dashboard, histórico, contas e reaplicações dependem deles.
- **Celular (375 px):** a navegação vira barra no rodapé e as tabelas viram cartões só com CSS (`lib/responsive-table.ts`), sem duplicar o HTML.
- O selo "por vasnev.art" no rodapé do bento é o crédito do componente de origem: mantenha.
- Acessibilidade básica: labels em inputs, contraste, navegação por teclado.
- Dados vêm da API via TanStack Query. Nenhum cálculo financeiro importante no front: ele só exibe o que o backend calculou.

## Segurança e privacidade

São dados financeiros reais. Trate como sensível.

- `data/`, `*.csv` (exceto `tests/fixtures/`), `*.db`, `.env` e `data/seed.json` no `.gitignore` desde o primeiro commit.
- Fixtures de teste sempre **anonimizadas**: troque nomes de estabelecimentos e valores.
- Não registre em log descrições ou valores de transações.
- A chave da API do Claude (`ANTHROPIC_API_KEY`) e o modelo (`ANTHROPIC_MODEL`) ficam no `.env` do backend. **Nunca** no frontend.
- **Antes de qualquer deploy:** HTTPS, segundo fator e backup do banco (o login já existe).

## Integração com Claude (fase futura)

- SDK oficial da Anthropic em Python, chamado só pelo backend.
- Usos previstos: categorizar lançamentos em `Outros`, gerar resumo mensal, responder perguntas sobre os gastos via **tool use** (o modelo chama funções do backend que consultam o banco; nunca recebe o banco inteiro).
- Envie ao modelo o mínimo de dados necessário.

## Referência: Securo (só para estudo)

O projeto open source **Securo** (AGPL-3.0) está em `C:\refs\securo-main`, fora deste repositório. Ele serve como **referência de arquitetura e de soluções**, não como fonte de código.

- **Pode:** ler o código, os testes e a documentação para entender como um problema foi resolvido, e explicar a abordagem ao usuário.
- **Não pode:** copiar ou adaptar trechos de código, testes, migrações, seeds ou listas de regras, nem mesmo funções pequenas. Escreva a implementação do zero, com nomes e estrutura próprios. Este projeto não é AGPL e precisa continuar livre de código do Securo.
- Quando uma solução foi inspirada no Securo, diga isso ao usuário e registre em `docs/REFERENCIAS.md` (ideia, arquivo do Securo consultado, onde foi aplicada).

## Licença

- O código deste projeto é original e a licença escolhida é **MIT** (arquivo `LICENSE` na raiz). Não troque sem confirmação do dono.
- O README deve ter uma seção **Agradecimentos** citando o Securo como inspiração de arquitetura, com link para o repositório original.

## Como trabalhar neste repositório

- Para mudanças grandes, **apresente um plano curto antes** de editar.
- Mudanças pequenas e focadas. Um assunto por commit, mensagens no padrão Conventional Commits (`feat:`, `fix:`, `test:`, `refactor:`, `docs:`).
- Código (variáveis, funções, classes) em **inglês**; textos de interface e mensagens ao usuário em **pt-BR**. Se o código existente já usa outro padrão, siga o existente.
- Ao terminar uma tarefa, explique em poucas linhas o que mudou e por quê (o dono está aprendendo).
- Quando tomar uma decisão de arquitetura nova, atualize este arquivo.
- Em dúvida sobre formato de banco, regra financeira ou layout: pergunte em vez de supor.

## Git, PRs e versões

O fluxo completo está no `CONTRIBUTING.md`. O que mais importa:

- **Nada direto na `main`:** branch `tipo/descricao-curta` → PR com o modelo preenchido → `CI Success` verde → merge commit. Sem force push.
- **Spec antes do código** (`docs/specs/`) quando a mudança mexe em banco, regra de dinheiro, API ou formato de arquivo.
- **Título do PR** em Conventional Commits: ele vira a mensagem do merge.
- **Sem atribuição a ferramentas de IA** em descrição de PR ou mensagem de commit (nada de "Generated with" nem `Co-Authored-By` de assistente).
- **`CHANGELOG.md`**, seção `[Não lançado]`: uma linha quando quem usa o app percebe a mudança. Publicar versão: `docs/RELEASE.md`.
- **Defeito fora do escopo** achado no caminho vira issue, não entra no PR atual.
- **Antes de abrir o PR:** `.\scripts\check.ps1` (com `-E2E` se mexeu em importação, regras, painel ou navegação).
- **CI:** job novo no `ci.yml` entra no `needs` do `ci-success`, e toda action é fixada por SHA (`scripts/tests/test_workflows.py` confere).

## Documentação do projeto

Este arquivo guarda só regras e especificações. O resto fica em `docs/`:

- `docs/ROADMAP.md`: fases, tarefas e o que já foi feito. Consulte antes de começar uma tarefa e marque o que concluir.
- `docs/REFERENCIAS.md`: ideias inspiradas no Securo e onde foram aplicadas.
- `docs/specs/`: specs das mudanças maiores e o modelo.
- `docs/RELEASE.md`: como publicar uma versão.
