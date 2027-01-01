# 0015: login, sessão e backup

- **Issue:** #15
- **Situação:** aceita

## Problema

A API não pede identificação. Quem alcançar a porta lê e apaga todos os lançamentos, e por isso o app não pode
ser publicado.

## Proposta

Um usuário (o dono do app), com login por senha e sessão guardada no servidor, identificada por um cookie.
O usuário é criado no terminal (`python -m app.auth create-user`); não há cadastro nem recuperação pela web.
Sem sessão válida, o front mostra só a tela de login.

Endpoints: `POST /auth/login`, `POST /auth/logout`, `POST /auth/logout-all`, `GET /auth/me`,
`POST /auth/password` (senha atual e nova; derruba as sessões e abre uma nova).

No terminal, `python -m app.auth create-user` cria o único usuário e `reset-password` redefine a senha e encerra
as sessões. Sem terminal (demo, e2e), a senha vai pela entrada padrão em UTF-8 com `--password-stdin`; o pipe
do Windows PowerShell 5.1 estraga acentos.

Tabelas (migração `0011`): `users` (uma linha só, garantida pelo banco em `singleton`;
nome único, hash), `sessions` (hash SHA-256 do token, usuário, criada em,
último uso) e `login_attempts` (IP, momento).

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Hash | `hashlib.scrypt`, sal de 16 bytes, N=2^17, r=8, p=1, chave de 32 bytes; `scrypt$n$r$p$sal$chave`; `hmac.compare_digest`; `maxmem` acima de 128 MiB; custo configurável só para os testes |
| Senha | 15 a 128 caracteres, qualquer caractere, sem regra de composição |
| Usuário inexistente | Mesmo 401, mesma mensagem, e calcula um scrypt de mesmo custo |
| Token | `secrets.token_urlsafe(32)`, novo a cada login; o banco guarda só o hash |
| Expiração | 12 h sem uso ou 7 dias desde o login; em aparelho de confiança, 30 dias desde o login ([0110](0110-aparelho-de-confianca.md)); o último uso é gravado no máximo a cada 5 min |
| Conferir a sessão | `GET /auth/me` não conta como uso; o front pergunta a cada minuto e ao voltar o foco, e esconde os dados se não conseguir confirmar, sem desmontar a tela; o cache só é apagado quando a sessão acaba (401 ou saída) |
| Sair durante a troca de senha | A troca não abre sessão nova se a atual foi encerrada; o botão fica desabilitado |
| Cookie | `HttpOnly`, `SameSite=Strict`, `Path=/`, sem `Domain`; nome configurável (a demo usa outro, porque portas não isolam cookies); `Secure` por padrão (`SESSION_COOKIE_SECURE=false` só para HTTP local) |
| Rotas | Negadas por padrão por um middleware ASGI, antes de o corpo ser lido (upload anônimo não é processado); públicas só `POST /auth/login`, `/health` e `/ready`. `/docs`, `/redoc` e `/openapi.json` só com `DEBUG=true` |
| CSRF | `POST`, `PUT`, `PATCH` e `DELETE`: se houver `Origin`, ele precisa estar em `APP_ORIGINS`; `Sec-Fetch-Site: cross-site` é recusado. Vale também no login |
| Host | `TrustedHostMiddleware` com `ALLOWED_HOSTS` (padrão: `localhost`, `127.0.0.1`, `api`) |
| CORS | Front e API na mesma origem (proxy do Vite ou nginx): `CORS_ORIGINS` vazio por padrão; `*` é recusado |
| Tentativas | 5 erros em 15 min do mesmo IP, ou 20 no total: 429 com `Retry-After`, antes de calcular o scrypt. A tentativa é inserida e confirmada antes de contar (incluindo a própria); acima do limite ou no sucesso ela é apagada. Vale para login e troca de senha. O teto global permite que um terceiro bloqueie o dono: redefinir a senha no terminal limpa tentativas e sessões |
| Tentativas simultâneas | Inserir, confirmar, contar e apagar ficam sob um lock no processo, então passam exatamente 5. Vale porque o app roda num processo só (um worker do Uvicorn); com mais de um, passariam menos, nunca mais |
| Sucesso | Apaga só a própria tentativa; os erros anteriores contam até sair da janela |
| Falha durante um `reset-password` | A falha é gravada de novo se a redefinição apagou a tentativa em andamento |
| Senha atual errada | 403 em `POST /auth/password`: 401 significa "sem sessão" e levaria à tela de login |
| Sessão | `logout` e `logout-all` sem sessão respondem 401; o cookie tem `Max-Age` de 7 dias (30 no aparelho de confiança); o último uso nunca anda para trás |
| Entrada inválida | O 422 de `/auth` é genérico e não devolve o que foi enviado; NUL ou surrogate no nome é 422 |
| Memória | No máximo 2 scrypt ao mesmo tempo |
| IP | Só usa `X-Real-IP` se `TRUST_PROXY=true` (Compose); o nginx sobrescreve o cabeçalho, a API deixa de publicar porta no Compose e o Uvicorn roda com `--no-proxy-headers` |
| Respostas | `Cache-Control: no-store` na API; CSP no nginx |
| Log | Nunca senha, token, descrição ou valor |

## Dados que já existem

A `0011` só cria tabelas. Depois de atualizar, o app pede o usuário antes de abrir; os lançamentos não mudam.
Todos os dados continuam sendo de um dono só: não há separação entre usuários.

## Backup

`python -m app.backup create [arquivo]` e `restore <arquivo>`, com `--docker` para o Postgres do Compose; o
`restore` aceita `--yes` (sem perguntar) e, no SQLite, `--port` (porta da API, para ver se está parada). Os
arquivos terminam em `.db` ou `.dump`, e o padrão, também da cópia de segurança, é `data/backups/`. SQLite pela API de backup do `sqlite3`; Postgres
com `pg_dump` e `pg_restore` rodando no contêiner do banco (a imagem da API não os tem). A restauração exige a API
parada e confirmação, guarda uma cópia do banco atual, roda `alembic upgrade head` e apaga `sessions` e
`login_attempts`, para não ressuscitar acesso revogado. A senha volta a ser a do backup. Só restaure arquivo
feito por você. O arquivo contém dados reais e nunca entra no git.

## Demo e testes

A demo cria um usuário fictício no banco da demo e mostra a senha no terminal. O e2e cria um usuário no banco
temporário antes de subir a API e faz login pela tela. A fixture do `conftest.py` cria usuário e sessão no banco
de teste e manda o cookie (`https://localhost`); a fábrica de sessões do middleware é trocável nos testes.
Dev, demo, e2e e Compose definem `APP_ORIGINS`. O smoke test do CI passa a esperar 401.

## Critérios de aceite

- [x] Dada qualquer rota não pública, sem cookie, a resposta é 401 (teste que percorre `app.openapi()["paths"]`, com quantidade mínima, mais um upload malformado)
- [x] Logout, troca de senha e expiração invalidam o cookie antigo
- [x] A sexta tentativa errada em 15 min recebe 429, também quando são simultâneas
- [x] Pedido que grava com `Origin` de fora é recusado
- [x] Backup seguido de restauração devolve os mesmos lançamentos, em SQLite e Postgres
- [x] A demo e o e2e funcionam com o login ligado
- [x] Um 401 em qualquer tela limpa os dados em cache e mostra o login

## Entrega

1. Migração, comandos, `/auth/*` e limite de tentativas, sem bloquear as outras rotas.
2. Middleware, `Origin`, `Host`, CORS, tela de login, demo, e2e, Compose, nginx e CI.
3. Backup e restauração.

Na parte 1, `Cache-Control: no-store` vale só para `/auth/*`; a parte 2 o estende à API toda. O motor do banco
esconde os parâmetros nas mensagens de erro, para hashes e dados não irem para o log.

## Alternativas descartadas

JWT (revogar exige lista no banco), Basic Auth no nginx (sem logout e deixa a API aberta), OAuth ou serviço de
terceiros (depende de domínio e credenciais). Argon2id seria a primeira escolha, mas pede dependência nova.

## Em aberto

HTTPS, domínio e deploy. Segundo fator (TOTP) antes de expor na internet. A #15 continua aberta até lá.
