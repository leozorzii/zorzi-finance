<div align="center">

# Zorzi Finance

**Finanças pessoais que rodam no seu computador: importe os extratos do banco, categorize e veja para onde o dinheiro vai.**

![Python](https://img.shields.io/badge/Python-3.12+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green)

</div>

App web pessoal, feito para uma pessoa só: roda **localmente** primeiro e depois pode ser publicado
num domínio próprio. Os dados financeiros ficam no seu banco local (SQLite) e não saem da sua máquina.

> Projeto de estudo: o código prioriza clareza a "esperteza", com testes e documentação para
> aprender com ele.

## O que ele faz

| | Recurso | Situação |
|---|---|---|
| 📥 | **Importar CSV** do Nubank (fatura do cartão e extrato da conta) com prévia, deduplicação e desfazer | ✅ pronto |
| 🗂️ | **Contas** criadas, editadas e excluídas na tela | ✅ pronto |
| 🏷️ | **Categorização** por regras que você cria, testa e reordena na tela; uma correção na prévia pode virar regra | ✅ pronto |
| ♻️ | **Reaplicar regras ao histórico**, com prévia, sem tocar no que você escolheu à mão, e com desfazer (da mais nova para a mais antiga) | ✅ pronto |
| 🔎 | **Transações** com filtros por mês, conta, categoria, texto e "fora dos relatórios", mais nota por lançamento | ✅ pronto |
| 📊 | **Dashboard** por categoria, dia e mês, por data da compra ou de caixa, com tema por cartão (claro e escuro) | ✅ pronto |
| 🧮 | **Relatório mensal** de gastos, com download em CSV para planilha | ✅ pronto |
| 🎯 | **Metas**: limites por categoria e metas de poupança | ⏳ planejado |
| 🗓️ | **Parcelas** futuras: o que ainda vai cair em cada fatura, a partir do que foi importado | ✅ pronto |
| 🧾 | **Gastos fixos** fora da fatura | ⏳ planejado |
| 🏦 | Importar **Banco Inter** (conta e cartão) | ⏳ aguarda CSV de exemplo |
| 📈 | **Investimentos**: Caixinhas do Nubank atreladas ao CDI, rendimento bruto e líquido de IR | ⏳ planejado |
| 🔗 | **Open Finance** via Pluggy (Meu Pluggy) | 📝 [planejado](docs/OPEN_FINANCE.md) |
| 🤖 | Resumo do mês e perguntas sobre os gastos com a API do Claude | ⏳ futuro |

O andamento detalhado está em [docs/ROADMAP.md](docs/ROADMAP.md).

## Como funciona a importação

```mermaid
flowchart LR
    A[CSV do banco] --> B[Detectar formato<br/>pelo cabeçalho]
    B --> C[Parser<br/>função pura]
    C --> D[Normalizar<br/>sinal e datas]
    D --> E[Deduplicar]
    E --> F[Categorizar<br/>motor de regras]
    F --> G[Prévia]
    G -->|você confirma| H[(Banco)]
```

- **Nada é salvo antes de confirmar.** Reimportar o mesmo arquivo, ou períodos que se sobrepõem, não duplica nada.
- **O dado do banco nunca é alterado:** a descrição original fica intacta; a tela mostra um nome legível e você pode anotar cada lançamento.
- **Cada importação pode ser desfeita inteira.**
- **Não são gastos:** pagamento de fatura, transferências entre as suas contas e aplicações/resgates de investimento ficam fora dos relatórios automaticamente.

## Stack

| Camada | Tecnologias |
|---|---|
| **Backend** | Python 3.12+, FastAPI, SQLAlchemy 2 (síncrono), Alembic, Pydantic v2 e pydantic-settings |
| **Banco** | SQLite em desenvolvimento, Postgres 16 no Docker (os mesmos testes rodam nos dois) |
| **Frontend** | Vite, React 19, TypeScript (strict), Tailwind 4, TanStack Query, React Router, componentes no estilo shadcn/ui |
| **Testes e qualidade** | pytest (SQLite em memória e Postgres), Vitest + Testing Library, ruff, oxlint, `tsc` |
| **Gerenciadores** | [uv](https://docs.astral.sh/uv/) (Python) e npm |

## Especificações importantes

- **Dinheiro nunca é `float`:** `Decimal` no Python, `NUMERIC(12, 2)` no banco, string decimal na API. Exibição em pt-BR (`R$ 1.108,96`).
- **Sinal:** saída `< 0`, entrada `> 0`, normalizado por cada importer.
- **Duas datas:** `date` (data da compra) e `effective_date` (data de caixa; no cartão, o vencimento da fatura).
- **Importers são funções puras** sobre texto, um por formato, com fixtures de CSV **anonimizadas** e testes escritos primeiro.
- **Motor de regras puro** (`services/rule_engine.py`): condições e ações em JSON, comparação sem acento e sem diferença de maiúsculas. Regras padrão editadas por você não são sobrescritas.
- **Tema por cartão** (todos, Nubank, Inter), claro e escuro, com contraste WCAG conferido por teste.
- **Interface 100% em português do Brasil.**

## Experimente com dados fictícios

Para ver o app funcionando sem ter conta em banco, o **modo demo** carrega cerca de seis meses de
lançamentos inventados (conta e cartão, parcelas, entradas e várias categorias) num banco separado,
`backend/demo.db`. Precisa dos mesmos [pré-requisitos](#como-rodar).

```bash
# terminal 1: carrega os dados e já sobe a API apontada para o banco da demo
cd backend
uv sync
uv run python -m app.demo --serve

# terminal 2 (um terminal novo, PowerShell): interface apontada para a API da demo
cd frontend
npm install
$env:API_PROXY_TARGET = "http://localhost:8010"   # no bash: export API_PROXY_TARGET=...
npm run dev
```

Abra o endereço que o Vite mostrar (normalmente http://localhost:5173). A API da demo usa a porta
**8010**, e não a 8000 do app normal, para a interface nunca misturar os dois. A variável
`API_PROXY_TARGET` vale até o terminal ser fechado.

- **Seus dados não são tocados:** o comando se recusa a usar a pasta `data/` ou um banco que já
  exista com outras contas, e não lê o `data/seed.json`.
- **Pode rodar quantas vezes quiser:** nada é duplicado; em outro dia, só entram os lançamentos que
  faltavam. Para começar do zero, pare a API e apague `backend/demo.db`.
- Se você criar ou excluir contas dentro da demo, o comando passa a recusar aquele arquivo: apague-o.
- Sem `--serve`, o comando só carrega os dados. A porta 8010 já está em uso? Use `--port` e ajuste
  o `API_PROXY_TARGET` para a mesma porta.
- Os lançamentos passam pela importação de verdade (parser, deduplicação e regras), a partir de CSVs
  gerados em memória (`app/demo_data.py`). Pessoas, valores e compras são inventados; algumas marcas
  conhecidas (Uber, Spotify…) aparecem só para acionar as regras padrão.

## Como rodar

Pré-requisitos: [uv](https://docs.astral.sh/uv/), Node.js 22.12 ou mais novo (o recomendado está em `.nvmrc`) e Git. O projeto foi desenvolvido no Windows com PowerShell.

```bash
# Backend (API em http://localhost:8000)
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --reload-dir app

# Frontend (http://localhost:5173), em outro terminal
cd frontend
npm install
npm run dev
```

Crie sua conta em http://localhost:5173/contas, depois envie um CSV em http://localhost:5173/importar e confira a prévia. No desenvolvimento o Vite
repassa `/api` para o backend, então não há CORS para configurar.

### Com Docker (Postgres)

```powershell
Copy-Item .env.example .env    # e defina POSTGRES_PASSWORD no .env
docker compose up --build
```

Sobe o Postgres, aplica as migrações e só então liga a API (http://localhost:8000) e a interface
(http://localhost:5173). Os dados ficam no volume `postgres-data`, que sobrevive a
`docker compose down` (**`down -v` apaga tudo**). As portas só atendem o próprio computador, porque
o app ainda não tem login. É um banco separado do SQLite: os dados não passam de um para o outro, e
o `data/seed.json` não é lido dentro do contêiner.

- `GET /health`: o processo está de pé.
- `GET /ready`: o banco responde e está na última migração (senão, 503 com o motivo).

### Dados pessoais (opcional)

O arquivo `data/seed.json` fica **fora do git** e guarda o que é só seu, como as pessoas conhecidas
(familiares cujo Pix o app deve mandar para "A confirmar"):

```json
{ "known_people": ["NOME COMPLETO"] }
```

### Testes e qualidade

```bash
# backend
cd backend
uv run pytest
uv run ruff check . && uv run ruff format .

# os mesmos testes no Postgres (o nome do banco precisa conter "test": as tabelas são recriadas)
$env:TEST_DATABASE_URL = "postgresql+psycopg://postgres:senha@127.0.0.1:5432/zorzi_test"
uv run pytest

# frontend (no PowerShell: no Git Bash o Vitest falha ao carregar)
cd frontend
npm run test
npm run lint
npm run typecheck
npm run build

# ponta a ponta (Playwright, só Chromium): sobe a API e o front nas portas 8012 e 5182
npx playwright install chromium   # só na primeira vez
npm run e2e
```

## Estrutura

```
zorzi-finance/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── models/        # Account, Transaction, Category, Rule, ImportLog, RuleRun
│   │   ├── schemas/       # Pydantic: entrada e saída da API
│   │   ├── importers/     # um parser por formato de CSV (+ detecção)
│   │   ├── services/      # categorização, ciclo do cartão, importação, dashboard, parcelas, regras
│   │   ├── routers/       # endpoints FastAPI
│   │   └── seed.py        # categorias e regras iniciais
│   ├── alembic/           # migrações
│   └── tests/fixtures/    # CSVs de exemplo anonimizados
├── frontend/src/
│   ├── pages/             # Dashboard, Transações, Parcelas, Importar, Regras, Contas
│   ├── components/        # inclusive components/ui
│   ├── lib/               # cliente da API, formatação
│   └── theme/             # tema por cartão e testes de contraste
├── data/                  # banco SQLite e CSVs reais (fora do git)
└── docs/                  # ROADMAP, REFERENCIAS, OPEN_FINANCE
```

## Privacidade e segurança

São dados financeiros reais, então: `data/`, `*.csv` (exceto as fixtures), `*.db` e `.env` ficam fora
do git; as fixtures de teste são anonimizadas; descrições e valores não vão para logs. Antes de
publicar na internet serão necessários autenticação, HTTPS, CORS restrito e backup do banco.

## Documentação

- [docs/ROADMAP.md](docs/ROADMAP.md): fases, tarefas e o que já foi feito
- [docs/OPEN_FINANCE.md](docs/OPEN_FINANCE.md): planejamento da integração com a Pluggy
- [docs/REFERENCIAS.md](docs/REFERENCIAS.md): ideias aproveitadas de projetos de referência
- [CLAUDE.md](CLAUDE.md): regras e contexto para trabalhar no repositório com o Claude Code

## Licença

[MIT](LICENSE).

## Agradecimentos

A arquitetura deste projeto se inspira no [Securo](https://github.com/securo-finance/securo), um app open source de finanças pessoais. Nenhum código dele foi copiado; o dashboard usa o componente Analytics Bento de [vasnev.art](https://vasnev.art) (via 21st.dev). As ideias aproveitadas estão listadas em [docs/REFERENCIAS.md](docs/REFERENCIAS.md).
