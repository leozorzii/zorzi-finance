# 0140: Finanças em quatro seções e fila "Para revisar"

- **Issue:** #140
- **Situação:** aceita
- **Substitui:** a tabela de navegação de finanças da [0131](0131-navegacao-e-telas-mock.md)
- **Relacionadas:** #142 (total do filtro, que pede backend)

## Problema

Finanças tem 12 páginas. Várias respondem à mesma pergunta em lugares diferentes (o que ainda vai sair: Gastos
fixos e Parcelas; o que preciso resolver: Faturas, Investimentos e a categoria "A confirmar"), e outras são
ações ou ajustes com cara de página (Importar, Senha).

## Proposta

Só o front muda. Nenhum banco, endpoint ou cálculo de dinheiro é tocado.

### Seções

| Seção | Endereço | Abas |
|---|---|---|
| Início | `/` | nenhuma |
| Lançamentos | `/transacoes` | nenhuma |
| Planejar | `/metas` | Metas `/metas`, Compromissos `/compromissos` |
| Investir | `/investimentos` | nenhuma |
| **Ajustes** (engrenagem no topo) | `/categorias` | Categorias `/categorias`, Contas `/contas`, Senha `/senha` |

Ajustes não está no rodapé nem nas seções da barra lateral: abre pela engrenagem no cabeçalho, visível nas telas
de finanças. Treinos não muda nesta spec.

### O destino de cada endereço

| Hoje | Passa a ser | O que continua valendo |
|---|---|---|
| `/` | Início, enxuto | mês, banco, visão compra/caixa, relatório mensal |
| (gráficos do painel) | `/analise`, pelo botão "Ver análise" | o painel inteiro, com os mesmos `?mes=` e `?visao=` |
| `/transacoes` | Lançamentos | todos os filtros, categoria, nota, paginação |
| `/importar` | igual, sem aba: abre pelo botão "Importar CSV" | prévia, correções, confirmar |
| `/faturas` | redireciona para `/revisar#faturas` | sugestões, ligados, sem par, ligar e desligar |
| `/revisar` | nova: Para revisar | |
| `/metas` | igual | metas e plano anual |
| `/gastos-fixos` | redireciona para `/compromissos` | `?mes=`, cadastrar, pagar, vincular, encerrar |
| `/parcelas` | redireciona para `/compromissos?ver=parcelas` | a projeção por mês |
| `/investimentos` | igual | |
| `/categorias` | Categorias e regras | criar, renomear, recolorir, excluir |
| `/regras` | redireciona para `/categorias#regras` | criar, editar, ordenar, ativar, excluir, reaplicar |
| `/contas` | igual, agora com o histórico de importações | desfazer uma importação |
| `/senha` | igual | |

Redirecionamentos usam `replace` (o voltar não fica preso) e preservam a consulta do endereço antigo.

### Regras dentro de Categorias

Cada categoria mostra as regras que mandam para ela, em português ("Nome contém IFOOD"), com editar e nova
regra. A **ordem é global** e a primeira regra que casa vence, então existe também a lista "Ordem das regras"
(mover, ativar, excluir), a mesma de hoje, com o "Reaplicar ao histórico". Regra sem categoria válida aparece
nessa lista, com o aviso de hoje. No resumo da categoria, uma condição por expressão regular aparece só como
"Padrão de texto": a expressão é vista ao editar a regra.

### Início

Na ordem: gasto do mês (com a variação e "Ver análise" e o relatório), Para revisar (contagem e os primeiros
itens), A vencer (gastos fixos em aberto do mês), metas em atenção ou estouradas, e gasto por categoria em
barras.

No topo ficam o mês e o banco, num controle pequeno (Todas, Nubank, Inter); compra ou caixa fica em "Filtros", que
conta 1 quando está em caixa. A partir de `lg`, o gasto, o relatório e as categorias ficam à esquerda, e Para
revisar, A vencer e metas à direita. Os três cartões coloridos seguem só na análise.

Nem tudo segue os filtros do topo: **mês, banco e visão** valem para o gasto e as categorias; metas e gastos
fixos seguem só o mês; a fila "Para revisar" é de tudo o que está pendente.

### Para revisar

| Item | Vem de | Conta como |
|---|---|---|
| Lançamento em categoria de tipo `pending` ("A confirmar") | `GET /transactions?category_id=` | 1 por lançamento |
| Pagamento de fatura com sugestão de par | `GET /bill-payments` | 1 por **pagamento**, mesmo com mais de uma sugestão |
| Movimento RDB sem caixinha | `GET /investments` (`pending`) | 1 por movimento |
| Gasto fixo com lançamento sugerido | `GET /fixed-expenses` (mês atual e anterior) | 1 por mês de gasto fixo |

Pagamentos "sem par" aparecem no painel de faturas, mas **não contam**: podem nunca ter par. Se uma das consultas
falhar, aquela parte mostra o erro; a tela nunca diz "nada para revisar" sem ter conseguido olhar.

Na fila, os pagamentos com **um único par** sugerido (que não serve a outro pagamento) também podem ser ligados em
lote, com confirmação; a ligação é uma a uma no servidor e para na primeira falha. O lote manda
`require_unique: true` em `POST /bill-payments/links`: o servidor responde 409 se, naquele momento, o pagamento tem
mais de um candidato ou o recebimento serve a outro pagamento. Se a lista muda com a confirmação aberta, ela fecha. No celular, a análise mostra
barras dos últimos 6 meses e as categorias em lista; o bento fica de `md` em diante.

### Lançamentos

Busca e mês à vista; conta, categoria, relatórios e visão num painel "Filtros", que abre no lugar e mostra
quantos estão ligados. A lista é agrupada por dia (sem soma por dia: a página pode cortar o dia), e a linha abre,
em qualquer largura, para trocar a categoria e escrever a nota.

## O que ficou de fora, por não caber em "só front"

| Proposta anterior | Por quê |
|---|---|
| "Outros" na contagem de Para revisar | a API não diz se "Outros" foi escolhido à mão; quem o escolheu nunca esvaziaria a fila |
| Total de entradas e saídas do filtro | a lista é paginada; somar no front daria errado (#142) |
| Valor da próxima fatura e um total único de compromissos | não há endpoint; gastos fixos e parcelas mostram cada um o seu total, sem somar |
| Desligar a fatura na própria linha do lançamento | a transação não traz o par; o painel completo fica em Para revisar |

Na fila, o gasto fixo olha só o **mês atual e o anterior**: a API é por mês, e o extrato costuma chegar depois
que o mês vira. Sugestões mais antigas continuam na tela Compromissos, naquele mês.

Open finance (Pluggy) fica para depois: nada na tela fala em sincronizar.

## Critérios de aceite

- [x] Todo endereço antigo abre a função correspondente, com a consulta preservada, a 375 e 1440 px (teste:
  `frontend/e2e/navegacao.spec.ts`).
- [x] Toda página é alcançada por cliques a partir do Início (mesmo teste).
- [x] Importar, desfazer, vincular gasto fixo e reaplicar regras continuam possíveis (jornadas e2e); ligar a fatura
  é coberto pelo teste do painel, porque as fixtures das jornadas não têm um par.
- [x] Para revisar conta um pagamento com duas sugestões como 1 e não mostra "nada" quando uma consulta falha.

## Entrega

| PR | Conteúdo |
|---|---|
| 1. `docs:` | Esta spec, a 0101 (Progresso) e a nota na 0131 |
| 2. `feat:` estrutura | Quatro seções, engrenagem, Compromissos, regras dentro de Categorias, histórico em Contas |
| 3. `feat:` uso diário | Início, Para revisar, Lançamentos. Fecha a #140 |
| 4. `feat:` Treinos | Progresso no demo (#141) |

## Ações ao abrir o item

Em toda lista, editar, excluir, desfazer, encerrar e arquivar só aparecem depois de abrir o item ("Opções"; em
Lançamentos, ao abrir a linha). Ligar, marcar como pago e registrar movimento continuam à vista.
