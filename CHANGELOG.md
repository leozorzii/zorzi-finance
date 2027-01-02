# Changelog

O que muda para quem usa o app. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e as versões, o [SemVer](https://semver.org/lang/pt-BR/). Como publicar uma versão: [docs/RELEASE.md](docs/RELEASE.md).

## [Não lançado]

### Corrigido

- No celular (375 e 390 px), o nome do app voltou a aparecer no topo (#146)
- Endereço de Treinos escrito com maiúsculas (`/TREINOS`) abre Treinos, e não "página não encontrada" (#148)

### Mudou

- Nas listas, editar, excluir, desfazer e encerrar ficam atrás de "Opções": aparecem ao abrir o item
- Em Para revisar, dá para ligar de uma vez os pagamentos com um único par sugerido (um a um continua)
- No celular, a Análise mostra barras dos últimos 6 meses e as categorias em lista; os gráficos completos ficam
  em telas largas
- Em Treinos, Hoje, os outros treinos ficam atrás de "Outro treino", e com o previsto já feito ele vira a ação
  principal
- No Início, o banco vira um controle pequeno (Todas, Nubank, Inter), compra ou caixa vai para "Filtros", e o
  gasto fica de um lado e o que pede decisão do outro
- Lançamentos agrupa por dia, e a categoria e a nota se editam ao abrir a linha
- O Início diz o mês, o banco e a visão do gasto, e não confunde "sem meta" ou "sem gasto fixo" com "tudo em
  dia"; Lançamentos vazio aponta para a importação (#155)
- A seção aberta fica marcada também por um traço no rodapé do celular; em telas médias o nome do módulo aparece
  no topo; e cada tela tem um só botão em destaque (#154)
- A primeira tela agora é o Início: gasto do mês, o que há para revisar, contas a vencer, metas em atenção e
  gasto por categoria. Os gráficos ficam em "Ver análise". Pagamentos de fatura, lançamentos a confirmar,
  aplicações sem caixinha e gastos fixos com lançamento sugerido ficam juntos em "Para revisar" (#140)
- Lançamentos mostra busca e mês, com os outros filtros em "Filtros"; no celular, categoria e nota abrem ao
  tocar na linha (#140)
- Finanças ficou com 4 seções (Início, Lançamentos, Planejar e Investir). Categorias, Contas e Senha abrem pela
  engrenagem no topo; as regras ficam dentro de Categorias; gastos fixos e parcelas, em Compromissos; e o
  histórico de importações também aparece em Contas. Os endereços antigos continuam funcionando (#140)
- No celular acabou o "Mais" do rodapé, e a troca de módulo abre uma folha acima dele (#131)
- No computador a navegação passou do topo para uma barra lateral, com as páginas agrupadas; em telas médias ela
  mostra só os ícones. No celular a barra do rodapé continua igual (#126)
- Cores novas no app inteiro, no claro e no escuro: marinho, névoa e menta (#117)
- O backend passa a exigir Python 3.14, a versão que o projeto já usava; no Windows, instale-o pelo python.org, porque com o do `uv` o login fica lento (#97)

### Adicionado

- Lançamentos mostra as entradas e saídas de tudo o que o filtro encontra (#142)
- Treinos: em Fichas, "Gerenciar exercícios" renomeia, arquiva e reativa; e a correção de um treino antigo
  aceita acrescentar um exercício. Exercício arquivado deixa de entrar no registro (#124)
- Ao entrar, dá para confiar no aparelho e não digitar a senha por 30 dias; a tela Trocar senha ganhou
  "Sair de todos os aparelhos". Há uma migração nova: faça o backup e rode `uv run alembic upgrade head`
  em `backend/`; o Docker Compose faz a migração sozinho (#110)
- Treinos: histórico por semana e por exercício, com correção e exclusão; divisão semanal; e três anéis em Hoje
  com o feito e o previsto da semana e do dia (#101)
- Treinos no celular: fichas, registro de séries já preenchidas com a última vez e de atividades (como um
  esporte), com o que está sendo registrado guardado no aparelho até o servidor confirmar (#101)
- Treinos: banco e API. Há uma migração nova: faça o backup e rode `uv run alembic upgrade head`
  em `backend/` antes de abrir o app; o Docker Compose faz a migração sozinho (#101)
- O app pode ser adicionado à tela de início do celular, com ícone próprio e sem a barra do navegador (#100)

### Corrigido

- Um endereço que não existe mostra "Página não encontrada", com o caminho de volta, em vez de uma tela em
  branco (#131)
- Arquivos malformados (campo enorme, data impossível, caractere nulo) são recusados com a linha, em vez de
  erro 500, e um extrato com identificador repetido avisa na prévia qual é a linha (#92)
- A importação recusa o arquivo, dizendo a linha, quando um valor está fora do formato do banco, tem mais de 2
  casas ou passa de R$ 9.999.999.999,99. Antes, uma fatura com ponto decimal era importada 100 vezes maior (#91)
- Os históricos de importações, planos anuais e reaplicações de regras mostram o horário no seu fuso; no SQLite
  apareciam 3 h adiantados (#83)
- Gastos fixos: o botão "Marcar como pago" é anunciado começando pelo texto visível, seguido do nome do gasto
- Uma regra com expressão regular complexa demais é recusada, para não travar o app. Se uma regra sua passar do
  limite, ela aparece com o aviso em Regras e fica ignorada até ser simplificada (#93)
- Um erro numa tela mostra um aviso com "Tentar de novo" em vez de deixar o app em branco, e cada página é
  baixada só quando aberta (#94)
- Pelo `start.ps1`, o limite de tentativas de login vale para cada aparelho, e a interface é servida com os
  mesmos cabeçalhos de segurança do contêiner (#95)
- Uma categoria escolhida à mão durante uma reaplicação de regras não é mais sobrescrita, e desfazer duas vezes
  ao mesmo tempo não dá erro (#95)

## [0.2.0] - 2026-12-27

### Mudou

- **O app agora pede login.** Depois de atualizar, crie o usuário uma vez, em `backend/`:
  `uv run python -m app.auth create-user` (no Docker: `docker compose exec api python -m app.auth create-user`). Os
  lançamentos não mudam. Antes, rode `uv run alembic upgrade head`; o Docker Compose faz isso sozinho (#15)
- Docker Compose: a API não publica mais porta própria; use `http://localhost:5173/api` (#15)

### Adicionado

- Backup automático do SQLite: um por dia ao subir o app e, se quiser, por uma tarefa do Windows
  (`.\scripts\schedule-backup.ps1`). Guarda os 14 mais novos sem tocar nos manuais (#79)
- `.\scripts\start.ps1` sobe o app com um comando, avisa o que falta e, com `-Tailscale`, liga o acesso pelos seus
  aparelhos (#78)
- Categorias: criar categorias de gasto, renomear e trocar a cor de qualquer uma e excluir as que você criou e que
  nada usa. Antes de atualizar, faça o backup e rode `uv run alembic upgrade head` (#64)
- Dá para usar o app no celular e em outros aparelhos seus pelo Tailscale, com HTTPS e sem publicar na internet
- Backup e restauração do banco: `uv run python -m app.backup create` e `restore` (no Docker, com `--docker`). Faça o
  backup antes de atualizar (#15)
- Tela de login, sair e trocar a senha; a sessão expira sozinha e os dados somem da tela (#15)
- Investimentos: caixinhas atreladas ao CDI, com aportes e resgates ligados ao extrato e rendimento bruto e líquido
  de IOF e IR, como estimativa. Para isso o app busca a taxa do CDI no Banco Central (#13)
- Metas: importar o plano anual de uma planilha `.xlsx`, escolhendo o destino de cada linha, com prévia mês a mês do
  que vira limite, do que vira aporte e do que fica de fora, e com desfazer (#63)
- Metas: editar ou encerrar uma meta com valores marcados para os próximos meses avisa que eles serão apagados (#63)

### Corrigido

- Importar: um arquivo grande demais é recusado antes de ser enviado por inteiro
- Metas: uma meta que termina no futuro continua ativa até lá, em vez de aparecer como encerrada (#63)
- Login: uma falha de rede ou do servidor ao conferir a sessão esconde a tela sem perder o formulário pela metade, também
  durante a troca de senha (#66)
- Metas: criar a mesma meta duas vezes ao mesmo tempo mostra aviso em vez de erro (#59)
- Relatório: o CSV soma o mesmo total do painel quando o arquivo traz mais de duas casas decimais (#57)
- Gastos fixos: desmarcar um mês pago adiantado volta a abri-lo, e débito com data futura não conta como pagamento (#55)
- Investimentos: a tela avisa quando as taxas não alcançam o aporte e quando o resgate passa do saldo estimado (#53)
- Faturas: confirmar uma ligação enquanto a importação do outro lado é desfeita não esconde mais o lançamento das sugestões (#50)
- Investimentos: aportar de novo no mesmo dia em que a caixinha foi zerada não apaga mais o aporte novo (#48)
- Metas: pagamento de fatura posto numa categoria de investimento não conta mais como aporte (#46)
- Parcelas: um estorno numerado como parcela não apaga mais a previsão da parcela de outra compra (#44)

## [0.1.0] - 2026-12-27

Primeira versão marcada. Reúne o que foi feito desde o início do projeto.

### Adicionado

- Importação de CSV do Nubank, fatura do cartão e extrato da conta, com prévia, deduplicação e desfazer (#1)
- Transações com filtros por mês, conta e categoria, busca e anotação, por data da compra ou de caixa (#1, #21)
- Categorias com cor e regras editáveis: testar antes de salvar, transformar uma correção em regra e reaplicar ao
  histórico com prévia e desfazer (#1, #4)
- Contas pela interface, com os dias de fechamento e de vencimento do cartão (#4)
- Painel com gasto por categoria, dia e mês, comparação entre meses e relatório mensal em CSV (#4)
- Reembolsos marcados pelo banco abatem o gasto da categoria (#23)
- Projeção das parcelas que ainda vão cair (#18)
- Metas: limite por categoria ou do mês e meta de aporte, com histórico (#25)
- Gastos fixos fora da fatura, com vencimento e marcação de pago (#35)
- Ligação entre o pagamento da fatura no extrato e o recebimento no cartão (#24)
- Modo demo com dados fictícios em banco separado (#19)
- Docker Compose com Postgres (#4)

### Corrigido

- Texto de comparação do painel em mês já encerrado (#16)
- Legenda do acumulado não fica mais por cima da curva no painel (#29)

### Limites conhecidos

- Sem login: use só no seu computador (#15)
- Sem importador do Banco Inter (#14)

[Não lançado]: https://github.com/leozorzii/zorzi-finance/compare/v0.2.0...main
[0.2.0]: https://github.com/leozorzii/zorzi-finance/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/leozorzii/zorzi-finance/releases/tag/v0.1.0
