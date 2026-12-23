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
| 🏷️ | **Categorização** por regras editáveis, com cores por categoria e correção na prévia | ✅ pronto |
| 🔎 | **Transações** com filtros por mês, conta, categoria, texto e "fora dos relatórios", mais nota por lançamento | ✅ pronto |
| 📊 | **Dashboard** por categoria, dia e mês, com tema por cartão (claro e escuro) | ✅ dados reais por compra ou caixa |
| ⚙️ | **Contas e regras** com teste, ordem de aplicação e criação na prévia | ✅ pronto |
| 📋 | **Relatório mensal de gastos** por categoria e por dia, com CSV | ✅ pronto |
| 🎯 | **Metas**: limites por categoria e metas de poupança | ⏳ planejado |
| 🧾 | **Gastos fixos** e **parcelas** futuras nas próximas faturas | ⏳ planejado |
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
| **Banco** | SQLite em desenvolvimento; Postgres 16 no Compose e na CI |
| **Frontend** | Vite, React 19, TypeScript (strict), Tailwind 4, TanStack Query, React Router, componentes no estilo shadcn/ui |
| **Testes e qualidade** | pytest (SQLite em memória), Vitest + Testing Library, ruff, oxlint, `tsc` |
| **Gerenciadores** | [uv](https://docs.astral.sh/uv/) (Python) e npm |

## Especificações importantes

- **Dinheiro nunca é `float`:** `Decimal` no Python, `NUMERIC(12, 2)` no banco, string decimal na API. Exibição em pt-BR (`R$ 1.108,96`).
- **Sinal:** saída `< 0`, entrada `> 0`, normalizado por cada importer.
- **Duas datas:** `date` (data da compra) e `effective_date` (data de caixa; no cartão, o vencimento da fatura).
- **Importers são funções puras** sobre texto, um por formato, com fixtures de CSV **anonimizadas** e testes escritos primeiro.
- **Motor de regras puro** (`services/rule_engine.py`): condições e ações em JSON, comparação sem acento e sem diferença de maiúsculas. Regras padrão editadas por você não são sobrescritas.
- **Tema por cartão** (todos, Nubank, Inter), claro e escuro, com contraste WCAG conferido por teste.
- **Interface 100% em português do Brasil.**

## Como rodar

Pré-requisitos: [uv](https://docs.astral.sh/uv/), Node.js 24.14.1 (veja `.nvmrc`) e Git. O projeto foi desenvolvido no Windows com PowerShell.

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

Abra http://localhost:5173/contas, crie uma conta e envie o CSV em Importar. No desenvolvimento o Vite
repassa `/api` para o backend, então não há CORS para configurar.

### Alternativa local com Postgres

Na raiz, com o Docker Desktop em execução, rode `docker compose up --build -d --wait`.
Abra [o painel](http://127.0.0.1:5182) e confira [a prontidão](http://127.0.0.1:8102/ready).
A API aplica as migrações no início. O Postgres escuta só no socket compartilhado com a API.
Os três processos rodam sem root. O volume do banco sobrevive a `docker compose down`.
Este banco começa vazio e é independente do SQLite. Os CSVs e o seed pessoal ficam fora das imagens.
O aplicativo é local e ainda não tem login.

### Conferir o mês

Na Visão geral, escolha banco, mês e data. Em **Compra**, o cartão entra no dia do lançamento.
Em **Caixa**, entra no vencimento. A conta corrente usa a mesma data nas duas visões.
Uma conta com histórico permite apenas mudar o nome. Para excluí-la ou alterar o ciclo,
desfaça os lotes primeiro. Desfazer remove os lançamentos daquele lote, inclusive notas e ajustes.

O painel soma saídas de categorias de gasto ou sem categoria, exceto lançamentos excluídos.
“Todos” inclui as demais instituições como “Outros”. Em São Paulo, o mês atual vai até hoje.
Meses anteriores são completos. A semana começa na segunda-feira e termina no corte escolhido.
A comparação usa a mesma extensão do período anterior, limitada ao fim daquele mês.
Cada categoria tem seu próprio bloco e conserva sua cor. O radar mostra o ano até o mês escolhido
e o ano anterior. Meses transcorridos sem gasto contam como zero.

Abra **Relatório mensal de gastos** para conferir os centavos por categoria, banco e dia.
O CSV traz as despesas do filtro atual, com as duas datas e valores positivos em reais
(UTF-8 com BOM, separador ponto e vírgula). Ele contém dados privados. O arquivo protege
campos de texto iniciados por sinais de fórmula e mantém os originais intactos no banco.

Em **Regras**, teste quantos lançamentos satisfazem as condições antes de salvar.
O teste considera a regra isolada. Na importação vence a primeira ativa que combinar.
Na prévia, corrija uma categoria e use **Criar regra**. A regra salva vale nas próximas
importações mesmo se cancelar o lote. As categorias do lote atual continuam como exibidas.
As novas regras iniciais não recategorizam o histórico. Corrija lançamentos antigos em Transações.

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

# frontend (no PowerShell: no Git Bash o Vitest falha ao carregar)
cd frontend
npm run test
npm run lint
npx tsc --noEmit
npm run build
```

Para repetir os testes em Postgres, defina `TEST_DATABASE_URL` com uma URL
`postgresql+psycopg` de um banco isolado com nome terminado em `_test` e permissão de criar
schemas. O pytest cria e remove apenas um schema temporário. Para exercitar também o Alembic,
aponte `DATABASE_URL` para esse banco descartável. A CI executa os dois modos.

## Estrutura

```
zorzi-finance/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── models/        # Account, Transaction, Category, Rule, ImportLog
│   │   ├── schemas/       # Pydantic: entrada e saída da API
│   │   ├── importers/     # um parser por formato de CSV (+ detecção)
│   │   ├── services/      # categorização, ciclo do cartão, deduplicação, importação
│   │   ├── routers/       # endpoints FastAPI
│   │   └── seed.py        # categorias e regras iniciais
│   ├── alembic/           # migrações
│   └── tests/fixtures/    # CSVs de exemplo anonimizados
├── frontend/src/
│   ├── pages/             # Dashboard, Transações, Importar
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
