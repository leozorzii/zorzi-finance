<div align="center">

# Zorzi Finance

**Finanças pessoais que rodam no seu computador: importe os extratos do banco, categorize e veja para onde o dinheiro vai.**

[![CI](https://github.com/leozorzii/zorzi-finance/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/leozorzii/zorzi-finance/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green)

</div>

## O que é

O banco exporta um CSV por fatura e por extrato, mas não responde bem a "para onde foi o dinheiro
este mês?": o pagamento da fatura aparece junto das compras, a compra no cartão sai do bolso só no
vencimento e as parcelas continuam caindo por meses. O Zorzi Finance junta esses arquivos, separa o
que é gasto do que é só dinheiro mudando de lugar e mostra o resultado por categoria, dia e mês, com
metas, contas fixas, parcelas a vencer e o rendimento estimado das caixinhas.

É um app web completo (API em FastAPI e interface em React) para **uma pessoa só**, que roda no
próprio computador: não há serviço hospedado nem conta em nuvem. O único acesso do app à internet é a
[consulta da taxa do CDI](#investimentos) no Banco Central. É também um projeto de estudo: o código
prioriza clareza a "esperteza".

![Importação de uma fatura na demo: escolher o arquivo, conferir a prévia, confirmar e ver o painel](docs/screenshots/importacao.gif)

<sub>Demo com dados fictícios: escolher a fatura, conferir a prévia (o que já existe é pulado), confirmar e abrir o painel.</sub>

## Destaques técnicos

As quatro decisões mais difíceis são deduplicação, as duas datas, as regras reversíveis e a API negada por
padrão. O porquê de cada uma está em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

| Problema | Como foi resolvido |
|---|---|
| Reimportar um arquivo não pode duplicar lançamentos | [Hash de deduplicação](#deduplicação) único por conta, com os limites documentados |
| Dinheiro não pode ter erro de arredondamento | [`Decimal` no backend e string decimal na API](#dinheiro-sem-float); o painel soma em centavos inteiros |
| Compra no cartão e saída do dinheiro têm datas diferentes | [Duas datas por lançamento](#as-duas-datas) e alternância no painel |
| Mudar uma regra não pode estragar o histórico | [Reaplicação com prévia e desfazer](#regras-reversíveis) |
| Dados financeiros exigem controle de acesso | [API negada por padrão](#login-e-acesso): rota nova já nasce protegida |
| SQLite no desenvolvimento, Postgres no Docker | A mesma suíte roda nos dois no CI, que também confere modelos × migrações |

## Capturas

Todas as imagens são do [modo demo](#experimente-com-dados-fictícios): pessoas, valores, compras e a
planilha do plano são inventados.

![Início no tema claro, com o gasto do mês, o que há para revisar, metas em atenção e gasto por categoria](docs/screenshots/dashboard.png)

| Login | Prévia da importação |
|---|---|
| ![Tela de login](docs/screenshots/login.png) | ![Prévia com 3 linhas novas e 34 já importadas](docs/screenshots/importacao-previa.png) |

| Metas | Plano anual (.xlsx) |
|---|---|
| ![Metas de um mês: batidas, não batida, dentro do limite e estourada](docs/screenshots/metas.png) | ![Prévia do plano anual: destino de cada linha da planilha e o resumo mês a mês](docs/screenshots/plano-anual.png) |

| Gastos fixos | Parcelas a vencer |
|---|---|
| ![Contas fixas de um mês, pagas e ligadas aos lançamentos](docs/screenshots/gastos-fixos.png) | ![Parcelas agrupadas pelo mês de vencimento](docs/screenshots/parcelas.png) |

| Investimentos | Regras |
|---|---|
| ![Caixinha com valor bruto e líquido estimados e um aporte esperando confirmação](docs/screenshots/investimentos.png) | ![Lista de regras e botão para reaplicar ao histórico](docs/screenshots/regras.png) |

<details>
<summary>Tema escuro</summary>

![Início no tema escuro](docs/screenshots/dashboard-escuro.png)

</details>

## Experimente com dados fictícios

Para ver o app funcionando sem ter conta em banco, o **modo demo** carrega cerca de seis meses de
lançamentos inventados (conta e cartão, parcelas, entradas e várias categorias), além de metas, contas
fixas, uma caixinha e algumas semanas de treino, num banco separado, `backend/demo.db`. As taxas do CDI da demo são fictícias e
ela não acessa o Banco Central. Precisa dos mesmos [pré-requisitos](#como-rodar).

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

Abra o endereço que o Vite mostrar (normalmente http://localhost:5173) e entre com o usuário fictício que o
primeiro terminal mostrou (`demo`). A API da demo usa a porta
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

## O que ele faz

| | Recurso | Situação |
|---|---|---|
| 📥 | **Importar CSV** do Nubank (fatura do cartão e extrato da conta) com prévia, deduplicação e desfazer | ✅ pronto |
| 🗂️ | **Contas** criadas, editadas e excluídas na tela | ✅ pronto |
| 🏷️ | **Categorização** por regras que você cria, testa e reordena na tela; uma correção na prévia pode virar regra | ✅ pronto |
| 🔐 | **Login** de usuário único, com sessão que expira, troca de senha e [backup e restauração](#backup-restauração-e-atualização) pelo terminal | ✅ pronto |
| ♻️ | **Reaplicar regras ao histórico**, com prévia, sem tocar no que você escolheu à mão, e com desfazer (da mais nova para a mais antiga) | ✅ pronto |
| 🔎 | **Transações** com filtros por mês (pela data da compra ou de caixa), conta, categoria, texto e "fora dos relatórios", mais nota por lançamento | ✅ pronto |
| 📊 | **Dashboard** por categoria, dia e mês, por data da compra ou de caixa, com tema por cartão (claro e escuro) | ✅ pronto |
| 🧮 | **Relatório mensal** de gastos, com download em CSV para planilha | ✅ pronto |
| 🎯 | **Metas**: limite por categoria (semana ou mês), limite total do mês e meta de aporte, com histórico. Dá para importar o plano do ano de uma planilha `.xlsx` | ✅ pronto |
| 🗓️ | **Parcelas** futuras: o que ainda vai cair em cada fatura, a partir do que foi importado | ✅ pronto |
| 🧾 | **Gastos fixos** fora da fatura, com vencimento, marcação de pago e lançamento sugerido | ✅ pronto |
| 🗂️ | **Categorias**: crie as suas, renomeie e escolha a cor entre as do tema | ✅ pronto |
| ↩️ | **Reembolsos** marcados pelo banco abatem o gasto da categoria | ✅ pronto |
| 💳 | **Pagamento de fatura** do extrato ligado ao recebimento no cartão, com a sua confirmação (botão na tela Lançamentos) | ✅ pronto |
| 🏦 | Importar **Banco Inter** (conta e cartão) | ⏳ aguarda CSV de exemplo |
| 🏋️ | **Treinos**: fichas, divisão semanal, registro de séries e cargas pelo celular, anéis da semana e histórico | ✅ pronto |
| 📈 | **Investimentos**: caixinhas atreladas ao CDI, com rendimento bruto e líquido de IOF e IR (estimativa) | ✅ pronto |
| 🔗 | **Open Finance** via Pluggy (Meu Pluggy) | 📝 [planejado](docs/OPEN_FINANCE.md) |
| 🤖 | Resumo do mês e perguntas sobre os gastos com a API do Claude | ⏳ futuro |

O andamento detalhado está em [docs/ROADMAP.md](docs/ROADMAP.md).

## Arquitetura

```mermaid
flowchart TD
    subgraph browser["Navegador"]
        UI["React + TanStack Query"]
    end
    FILES["CSV do banco<br/>plano anual .xlsx"] --> UI
    UI -- "/api" --> PROXY["proxy<br/>Vite (dev) ou nginx (Docker)"]
    subgraph api["API FastAPI"]
        MW["middlewares<br/>no-store, Host, AccessGate<br/>(origem e sessão)"] --> ROUTERS["routers<br/>endpoints + schemas Pydantic"]
        ROUTERS --> SVC["services<br/>regras de negócio"]
        ROUTERS -- "consultas simples" --> ORM
        SVC --> IMP["importers<br/>CSV e .xlsx"]
        SVC --> ENG["rule_engine<br/>função pura"]
        SVC --> ORM["models<br/>SQLAlchemy 2"]
    end
    PROXY --> MW
    ORM --> DB[("SQLite ou Postgres")]
    MW -. "confere a sessão" .-> DB
    SVC -- "só as datas que faltam" --> BCB["Banco Central<br/>taxa do CDI"]
    CLI["terminal<br/>app.auth, app.backup"] --> DB
```

Os totais (painel, metas, gastos fixos, parcelas e investimentos), a deduplicação e a data de caixa
são calculados no backend.

### Modelo de dados

Parcial: só as relações e os campos principais. Login (usuário, sessões e tentativas) e a importação
do plano anual têm tabelas próprias; tudo está em `backend/app/models/`.

```mermaid
erDiagram
    Account ||--o{ Transaction : tem
    Account ||--o{ ImportLog : recebe
    ImportLog |o--o{ Transaction : agrupa
    Category |o--o{ Transaction : classifica
    RuleRun ||--o{ RuleRunChange : registra
    Transaction ||--o{ RuleRunChange : muda
    Category |o--o{ Goal : limita
    Goal ||--o{ GoalVersion : "valor por período"
    Category ||--o{ FixedExpense : classifica
    FixedExpense ||--o{ FixedExpenseVersion : "valor e vencimento"
    FixedExpense ||--o{ FixedExpensePayment : "pago no mês"
    Transaction |o--o| FixedExpensePayment : comprova
    Investment ||--o{ InvestmentMovement : "aportes e resgates"
    Transaction |o--o| InvestmentMovement : origina

    Transaction {
        uuid id
        decimal amount "negativo é saída"
        date date "compra"
        date effective_date "caixa"
        string dedup_hash "único por conta"
        uuid transfer_pair_id "liga as duas pontas"
        bool exclude_from_reports
    }
```

As regras (`Rule`) guardam condições e ações em JSON, e as taxas do CDI ficam em cache em tabelas
próprias (`CdiRate` e `CdiCoverage`).

### Fluxo de importação

```mermaid
flowchart TD
    A["CSV + conta escolhida"] --> B["Detectar formato pelo cabeçalho"]
    B --> C["Parser (função pura): normaliza sinal, data e valor"]
    C --> D["Hash de deduplicação"]
    D --> E["Categorizar pelas regras"]
    E --> F["Prévia: nada é gravado"]
    F -- "você confirma: o mesmo arquivo é reenviado" --> G["Refaz a conta e pula o que já existe"]
    G --> H[("Lançamentos + ImportLog")]
    H -- "desfazer" --> I["Apaga o lote inteiro"]
```

O servidor não guarda a prévia: confirmar reenvia o arquivo com as categorias que você corrigiu.

### As duas datas

Todo lançamento tem `date` (quando foi feito) e `effective_date` (quando o dinheiro sai). Na conta
corrente são iguais. No cartão, `effective_date` é o vencimento da fatura. Exemplo com fechamento no
dia 28 e vencimento no dia 5:

```mermaid
flowchart LR
    A["Compra em 27/12<br/>date = 27/12"] --> F1["Fatura que fecha em 28/12"]
    F1 --> V1["effective_date = 05/01"]
    B["Compra em 28/12<br/>date = 28/12<br/>(dia do fechamento)"] --> F2["Fatura que fecha em 28/01"]
    F2 --> V2["effective_date = 05/02"]
```

O dashboard e a tela Transações alternam entre **Data da compra** e **Data de caixa**. A convenção do ciclo (compra no dia
do fechamento vai para a próxima fatura) está toda em `backend/app/services/card_cycle.py`.

## Decisões técnicas

### Deduplicação

Cada lançamento tem um hash, único por conta no banco.

- **Extrato da conta:** o arquivo traz um identificador por lançamento, e o hash usa só a conta e
  ele. Reimportar períodos que se sobrepõem não duplica.
- **Fatura do cartão:** não há identificador. O hash usa conta, data, título, valor e a **ordem de
  ocorrência** dentro do arquivo, então duas corridas iguais no mesmo dia continuam sendo duas e
  reimportar o mesmo arquivo não duplica. Entre arquivos diferentes a garantia é menor: se cada um
  trouxer só uma de duas compras idênticas, a segunda é tratada como repetida; se o banco mudar o
  título ou a data de uma linha, ela entra de novo.

### Dinheiro sem float

`Decimal` no Python, `NUMERIC(12, 2)` no banco e string decimal na API (`"144.90"`). Como o SQLite
guarda `NUMERIC` como ponto flutuante, o dashboard soma em **centavos inteiros**. O frontend converte
para número para exibir, desenhar os gráficos e somar os totais de conferência da prévia; o que é
gravado vem do backend, em `Decimal`. No plano anual, nem a prévia soma no frontend: a conta é a mesma da gravação.

### Regras reversíveis

Mudar uma regra não altera o que já foi importado. Para aplicar ao histórico há uma prévia, você
escolhe o que aceitar e pode **desfazer a aplicação**. O que você categorizou à mão nunca é
proposto, e desfazer pula o que foi alterado depois. Se duas aplicações mexeram nos mesmos
lançamentos, a mais nova precisa ser desfeita primeiro. Regras padrão que você editou não são
sobrescritas na inicialização.

### Projeção de parcelas

A tela Parcelas é calculada a cada consulta a partir das faturas importadas: nada é gravado, e a
previsão não entra no dashboard nem no relatório. Cada arquivo conta como uma fatura (se juntar várias, vale a data de cada linha), linhas com o
mesmo cartão, nome, número de parcelas e mês inicial (e valores quase iguais) formam uma compra, e
o que falta é projetado uma parcela por fatura. Quando as datas não deixam claro em que fatura a
parcela cai, a previsão aparece sinalizada. O código é `backend/app/services/installments.py`.

### Reembolsos

Uma entrada com o tipo "Reembolso recebido" no extrato, numa categoria de gasto, abate o gasto dessa
categoria na mesma instituição e no mês em que o dinheiro voltou. Nada é gravado: o abatimento é
calculado na consulta e nunca deixa um total negativo.

### Metas e gastos fixos

O valor definido tem uma data a partir da qual vale: por padrão, uma mudança vale do período atual em
diante e o histórico fica como estava. O realizado das metas é calculado na leitura. Nos gastos fixos,
só o pagamento é gravado, e marcar como pago **não cria lançamento**, então nada é contado em dobro.

### Investimentos

O extrato não diz de qual caixinha é cada aplicação ou resgate, então o app lista os lançamentos e
você confirma o vínculo. O rendimento capitaliza o CDI por dia útil (dia com taxa publicada), com
IOF regressivo e IR por aporte, e o resgate consome os aportes mais antigos primeiro. É uma
**estimativa**; o valor oficial é o do banco. Detalhes na
[spec 0013](docs/specs/0013-investimentos-cdi.md).

As taxas vêm da API SGS do Banco Central e ficam em cache. A consulta acontece quando você usa a
tela Investimentos e envia só o número da série e o intervalo de datas. Para o app não acessar a
rede, use `CDI_FETCH_ENABLED=false`: no `backend/.env` ou, com Docker, no `.env` da raiz.

### Login e acesso

- A API **nega por padrão**: um middleware recusa o pedido sem sessão antes de ler o corpo, então uma
  rota nova já nasce protegida e um upload anônimo nem é processado. Só login e as checagens de saúde
  são públicos.
- Senha com `scrypt`; no banco fica só o hash (SHA-256) do token de sessão. O cookie é `HttpOnly` e
  `SameSite=Strict`, e pedidos que gravam vindos de outra origem são recusados.
- Há limite de tentativas de login. O usuário é um só, criado pelo terminal: menos superfície, em troca
  de não haver cadastro nem recuperação pela web.

Detalhes e limites na [spec 0015](docs/specs/0015-login.md).

### O que não é gasto

Ficam fora dos relatórios automaticamente o pagamento de fatura, as aplicações e resgates de RDB, o
boleto cujo beneficiário é o Banco Inter e o que estiver em categoria de transferência, investimento
ou "A confirmar". A descrição do banco é preservada (em parcelas, o sufixo `- Parcela 3/4` vira
campos próprios, e a linha original fica guardada em `raw_data`).

## Stack

| Camada | Tecnologias |
|---|---|
| **Backend** | Python 3.14, FastAPI, SQLAlchemy 2 (síncrono), Alembic, Pydantic v2 e pydantic-settings |
| **Banco** | SQLite em desenvolvimento, Postgres 16 no Docker (os mesmos testes rodam nos dois) |
| **Frontend** | Vite, React 19, TypeScript (strict), Tailwind 4, TanStack Query, React Router, componentes no estilo shadcn/ui |
| **Testes e qualidade** | pytest (SQLite em memória e Postgres), Vitest + Testing Library, Playwright, ruff, oxlint, `tsc` |
| **CI** | GitHub Actions: backend em SQLite e Postgres com conferência das migrações, frontend em Node 22 e 24, Docker Compose, ponta a ponta, barreira contra dados reais e CodeQL |
| **Gerenciadores** | [uv](https://docs.astral.sh/uv/) (Python) e npm |

## Outros cuidados

- Sinal: saída `< 0`, entrada `> 0`, normalizado por cada importer.
- Parsers e motor de regras são funções puras, testadas com fixtures **anonimizadas**.
- Tema por cartão (todos, Nubank, Inter), claro e escuro, com contraste WCAG conferido por teste.
- Interface em português do Brasil.

## Como rodar

Pré-requisitos: [uv](https://docs.astral.sh/uv/), Node.js 22.12 ou mais novo (o recomendado está em `.nvmrc`) e Git. O projeto foi desenvolvido no Windows com PowerShell. No Windows, instale antes o Python 3.14 do [python.org](https://www.python.org/downloads/): sem ele o `uv` baixa um, e o login fica bem mais lento.

```bash
# Backend (API em http://localhost:8000)
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.auth create-user    # só na primeira vez
uv run uvicorn app.main:app --reload --reload-dir app --no-proxy-headers

# Frontend (http://localhost:5173), em outro terminal
cd frontend
npm install
npm run dev
```

Depois da primeira vez, para usar o app basta um comando, no PowerShell, na raiz:

```powershell
.\scripts\start.ps1    # http://localhost:5173; Ctrl+C encerra tudo
```

Ele faz o [backup do dia](#backup-automático-sqlite), sobe a API (sem `--reload`) e a interface compilada, recusa portas já ocupadas e avisa, sem mexer em nada, se o
banco não está na última migração ou se falta o usuário (sem banco, ele para e mostra o que rodar). Para outras portas, use `-ApiPort` e `-FrontPort` e inclua o
endereço novo em `APP_ORIGINS`. Se o Windows bloquear o script, rode
`powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1`. Para mexer no código, continue com os comandos acima,
que recarregam sozinhos.

Crie sua conta em http://localhost:5173/contas, depois envie um CSV em http://localhost:5173/importar e confira a prévia. No desenvolvimento o Vite
repassa `/api` para o backend, então não há CORS para configurar.

### Usuário e senha

O app pede login ([spec](docs/specs/0015-login.md)). Há um usuário só, criado no terminal, dentro de `backend/`
(não há cadastro nem recuperação pela web):

```powershell
uv run python -m app.auth create-user       # pede o nome e a senha (15 a 128 caracteres)
uv run python -m app.auth reset-password    # troca a senha e encerra as sessões
```

Dá para trocar a senha e sair pelo botão da conta, no topo. A sessão dura 12 horas sem uso ou 7 dias; marcando
"Confiar neste aparelho" no login, dura 30 dias. Em Trocar senha há "Sair de todos os aparelhos".

- Abra o app por `http://localhost:5173`. Se o navegador não guardar a sessão em HTTP (o Safari não guarda cookie
  `Secure` fora do HTTPS), ponha `SESSION_COOKIE_SECURE=false` em `backend/.env`.
- Abriu o front em outra porta ou endereço? Inclua-o em `APP_ORIGINS` (lista JSON, em `backend/.env`), senão o
  login é recusado.

### No celular e em outros aparelhos (Tailscale)

O [Tailscale](https://tailscale.com/) cria uma rede privada entre os seus aparelhos, com HTTPS e sem abrir o app para
a internet. O app continua rodando no seu computador, que precisa estar ligado.

1. Instale o Tailscale no computador (`winget install Tailscale.Tailscale`) e no celular, com a mesma conta.
2. Na raiz do repositório: `.\scripts\start.ps1 -Tailscale`. Ele sobe o app e roda
   `tailscale serve --bg http://localhost:5173`.
3. Na primeira vez o Tailscale pede para ligar o HTTPS da sua rede e mostra o endereço, do tipo
   `https://nome-do-pc.sua-rede.ts.net`.
4. Em `backend/.env`, aceite esse endereço e rode o script de novo:
   `APP_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173","https://nome-do-pc.sua-rede.ts.net"]`

O `serve` continua ligado depois de fechar o app; sem `-Tailscale`, o script só mostra o estado. Para desligar:
`tailscale serve reset`. Não use `tailscale funnel`, que publica o app para qualquer pessoa.

### Backup, restauração e atualização

Dentro de `backend/`:

```powershell
uv run python -m app.backup create               # grava em data/backups/
uv run python -m app.backup create D:\copia.db   # ou no arquivo que você escolher
uv run python -m app.backup restore D:\copia.db  # com a API parada; pede confirmação
```

Com o Docker Compose, acrescente `--docker` (o arquivo termina em `.dump`, e o comando roda no seu computador,
não dentro do contêiner):

```powershell
uv run python -m app.backup create --docker
docker compose stop api                       # só para restaurar
uv run python -m app.backup restore --docker ..\data\backups\NOME.dump
docker compose up -d --build
```

A restauração prepara o banco à parte, aplica as migrações, encerra todas as sessões e só então troca o atual,
guardando antes uma cópia dele em `data/backups/`. A senha volta a ser a do backup (se ele for anterior ao login,
rode `create-user`). Restaure só arquivos que você mesmo gerou. No SQLite, o comando confere se a API está parada
pela porta 8000 (mude com `--port`). Se o banco atual estiver estragado, o `restore` não grava por cima: mova o arquivo
(e os terminados em `-journal` e `-wal`) para outra pasta e rode de novo.

No Postgres, o banco atual é renomeado antes da troca e a cópia de segurança sai dele. Se a restauração for
interrompida no meio (queda de energia, janela fechada), ele continua lá, com um nome `zorzi_old_…` que o comando
mostra na tela: não o apague. Quando há `-journal` ou `-wal` no SQLite, são guardadas duas cópias de segurança.

O backup tem os seus dados reais, sem criptografia. Guarde uma cópia fora deste computador, em lugar seu, e nunca
no git.

#### Backup automático (SQLite)

O `start.ps1` faz um backup por dia ao subir o app (`-NoBackup` pula). Para não depender de abrir o app, registre uma
tarefa diária no Agendador do Windows, na raiz do repositório e sem administrador:

```powershell
.\scripts\schedule-backup.ps1                        # todo dia às 12:00
.\scripts\schedule-backup.ps1 -Time 21:30 -Keep 30   # troca o horário e quantos guardar
.\scripts\schedule-backup.ps1 -Remove
```

Se o computador estava desligado no horário, a tarefa roda depois que você entrar. Ela não mostra janela: para conferir,
use `Get-ScheduledTaskInfo -TaskName 'Zorzi Finance - backup diario'` (`LastTaskResult` 0 é sucesso) ou olhe a data do
arquivo mais novo. Se mover a pasta do repositório, registre de novo.

Os dois usam `uv run python -m app.backup auto`, que grava `data/backups/auto-*.db` e guarda os 14 mais novos
(`--keep`). Só esses são apagados: os manuais (`zorzi-*`), os com nome seu e os `antes-de-restaurar-*` ficam. Para outra
pasta (um disco externo, por exemplo), defina `BACKUP_DIR` em `backend/.env`. No Postgres não há backup automático.

**Para atualizar o app**, faça o backup antes de migrar o banco. Pare a API e, na raiz do repositório:

```powershell
git pull
cd backend
uv sync
uv run python -m app.backup create      # funciona no banco ainda sem as migrações novas
uv run alembic upgrade head
cd ../frontend
npm install
```

Vindo de uma versão sem login, crie o usuário depois de migrar: `uv run python -m app.auth create-user`
(no Docker, `docker compose exec api python -m app.auth create-user`).

No Docker, `up --build` já migra o banco, então o backup vem antes dele:

```powershell
git pull
cd backend
uv sync
uv run python -m app.backup create --docker
docker compose up -d --build
```

### Com Docker (Postgres)

```powershell
Copy-Item .env.example .env    # e defina POSTGRES_PASSWORD no .env
docker compose up --build

# em outro terminal, só na primeira vez:
docker compose exec api python -m app.auth create-user
```

Sobe o Postgres, aplica as migrações e só então liga a API e a interface (http://localhost:5173). Só a
interface publica porta, e apenas para o próprio computador; a API responde pelo mesmo endereço, em `/api`.
Os dados ficam no volume `postgres-data`, que sobrevive a `docker compose down` (**`down -v` apaga tudo**). É um
banco separado do SQLite: os dados não passam de um para o outro, e o `data/seed.json` não é lido dentro do
contêiner.

- `GET /health` (pelo Compose, `/api/health`): o processo está de pé.
- `GET /ready` (`/api/ready`): o banco responde e está na última migração (senão, 503 com o motivo).

### Dados pessoais (opcional)

O arquivo `data/seed.json` fica **fora do git** e guarda o que é só seu, como as pessoas conhecidas
(familiares cujo Pix o app deve mandar para "A confirmar"):

```json
{ "known_people": ["NOME COMPLETO"] }
```

### Testes e qualidade

Tudo de uma vez, em paralelo (PowerShell, na raiz; `-E2E` inclui os testes de ponta a ponta):

```powershell
.\scripts\check.ps1
```

Ou por partes:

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
│   │   ├── models/        # contas, lançamentos, categorias, regras, metas, gastos fixos, investimentos
│   │   ├── schemas/       # Pydantic: entrada e saída da API
│   │   ├── importers/     # um parser por formato de CSV (+ detecção) e o do plano anual
│   │   ├── services/      # importação, painel, parcelas, metas, gastos fixos, rendimento do CDI…
│   │   ├── routers/       # endpoints FastAPI
│   │   ├── seed.py        # categorias e regras iniciais
│   │   └── demo.py        # modo demo
│   ├── alembic/           # migrações
│   └── tests/fixtures/    # CSVs de exemplo anonimizados
├── frontend/
│   ├── src/pages/         # Início, Análise, Para revisar, Lançamentos, Importar, Metas,
│   │                      # Compromissos (gastos fixos e parcelas), Investimentos, Categorias, Contas, Senha
│   │                      # e training/ (Hoje, Histórico, Fichas, Semana)
│   ├── src/components/    # inclusive components/ui
│   ├── src/lib/           # cliente da API, formatação
│   ├── src/theme/         # tema por cartão e testes de contraste
│   └── e2e/               # testes de ponta a ponta (Playwright)
├── scripts/               # subir o app, conferência local e checagens do CI
├── data/                  # banco SQLite e CSVs reais (fora do git)
└── docs/                  # ROADMAP, specs, capturas e referências
```

## Limitações

- **Banco Inter não tem importador.** Falta um CSV de exemplo; o cartão "Inter" do dashboard fica sem
  dados. Só há CSV do Nubank (fatura e extrato): nada de PDF, planilha ou Open Finance.
- **O `.xlsx` do plano anual vira metas, nunca lançamentos**, e só um formato é aceito: a aba `ANUAL` descrita na
  [spec 0063](docs/specs/0063-importar-plano-anual.md).
- **Data das parcelas no cartão não confirmada.** Ainda não se sabe, com uma fatura real, se o Nubank
  data a parcela no mês da cobrança ou repete a data da compra. Se repetir, o `effective_date` das
  parcelas 2 em diante (e o dashboard por data de caixa) fica errado. O modo demo assume o mês da
  cobrança, então não serve de prova.
- **A projeção de parcelas é uma estimativa:** não sabe de antecipações nem cancelamentos futuros.
- **Ainda não publique na internet.** Há login com senha, mas faltam HTTPS e segundo fator
  ([#15](https://github.com/leozorzii/zorzi-finance/issues/15)).
- **Transferências entre as suas contas não são detectadas** (fora os casos listados em
  [O que não é gasto](#o-que-não-é-gasto)). Um Pix para você mesmo pode aparecer como gasto, e o
  recebido como renda, até você trocar a categoria.
- **O abatimento de reembolsos é restrito:** Pix comum recebido, crédito na fatura do cartão e
  reembolso categorizado como Renda não abatem. Também não há casamento com a compra original: o que
  passar do gasto da categoria naquele mês e instituição não abate nada.
- **Investimentos são estimativa.** O "Resgate RDB" do extrato é tratado como valor líquido, e isso e
  o saldo calculado ainda não foram conferidos com um resgate e uma caixinha reais. Não há calendário
  de feriados (dia útil é o dia com taxa publicada).
- **As metas usam a data da compra**, mesmo com o painel em data de caixa.
- **O app acessa o Banco Central** para buscar a taxa do CDI ([como desligar](#investimentos)).
- Deduplicação no cartão tem os limites descritos em [Deduplicação](#deduplicação).
- O [backup](#backup-restauração-e-atualização) não tem criptografia, e o automático (só SQLite) fica no mesmo
  computador, a menos que você aponte `BACKUP_DIR` para outro lugar.

## Privacidade e segurança

São dados financeiros reais, então: `data/`, `*.csv` (exceto as fixtures), `*.db` e `.env` ficam fora
do git, assim como os backups (`*.db` e `*.dump`); as fixtures de teste são anonimizadas; descrições e
valores não vão para logs. O app tem login, mas **ainda não é para publicar na internet** (veja
[Limitações](#limitações)).

## Documentação

- [CHANGELOG.md](CHANGELOG.md): o que mudou em cada versão ([como publicar](docs/RELEASE.md))
- [docs/ARQUITETURA.md](docs/ARQUITETURA.md): as decisões de arquitetura e o porquê
- [docs/ROADMAP.md](docs/ROADMAP.md): fases, tarefas e o que já foi feito
- [docs/OPEN_FINANCE.md](docs/OPEN_FINANCE.md): planejamento da integração com a Pluggy
- [docs/REFERENCIAS.md](docs/REFERENCIAS.md): ideias aproveitadas de projetos de referência
- [CONTRIBUTING.md](CONTRIBUTING.md): fluxo de trabalho, branches, commits e regras da `main`
- [docs/specs/](docs/specs/README.md): specs das mudanças maiores
- [SECURITY.md](SECURITY.md): como avisar de uma falha
- [CLAUDE.md](CLAUDE.md): regras e contexto para trabalhar no repositório com o Claude Code

## Licença

[MIT](LICENSE).

## Agradecimentos

A arquitetura deste projeto se inspira no [Securo](https://github.com/securo-finance/securo), um app open source de finanças pessoais. Nenhum código dele foi copiado; o dashboard usa o componente Analytics Bento de [vasnev.art](https://vasnev.art) (via 21st.dev). As ideias aproveitadas estão listadas em [docs/REFERENCIAS.md](docs/REFERENCIAS.md).
