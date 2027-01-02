# 0131: navegação por seções e telas com dados fictícios

- **Issue:** #131 (navegação) e #132 (telas fictícias)
- **Situação:** aceita
- **Depende de:** #100 (casca de módulos) e #126 (barra lateral)
- **Relacionada:** #107 (plataforma pessoal), [0101](0101-treinos.md) (treinos) e [0104](0104-nutricao.md) (nutrição)

## Problema

Finanças tem 10 páginas no menu; no celular, 6 ficam atrás de "Mais". Com mais módulos, isso piora. Um endereço
que não existe abre o app com a página em branco. E as telas dos módulos novos precisam ser vistas antes de existir
backend para elas.

## Navegação

> A tabela de finanças abaixo foi substituída pela [0140](0140-financas-enxuta.md) (quatro seções e Ajustes na
> engrenagem).

Nenhuma URL muda. Finanças passa a ter 5 **seções**; as que têm mais de uma página mostram **abas** no alto.

| Seção | Rótulo no rodapé | Abas (endereços) |
|---|---|---|
| Visão geral | Geral | `/` |
| Transações | Transações | Lançamentos `/transacoes`, Importar `/importar`, Faturas `/faturas` |
| Planejar | Planejar | Metas `/metas`, Gastos fixos `/gastos-fixos`, Parcelas `/parcelas` |
| Investir | Investir | `/investimentos` |
| Ajustes | Ajustes | Categorias `/categorias`, Regras `/regras`, Contas `/contas`, Senha `/senha` |

Treinos continua com Hoje, Histórico, Fichas e Semana, sem abas.

- **Computador:** a barra lateral lista os módulos e, abaixo do módulo ativo, as seções dele.
- **Celular:** o rodapé mostra as seções do módulo ativo, no máximo 5, sem "Mais". O botão de módulo no alto abre
  uma folha com os módulos e os ícones.
- A seção fica marcada em qualquer uma das abas dela, inclusive ao abrir o endereço direto.
- O título de cada página não muda.

### Página não encontrada

| Endereço | Resultado |
|---|---|
| Não existe (ex.: `/saude` sem os mocks, `/metas/x`) | "Página não encontrada" e link para a Visão geral |
| Não existe dentro de `/treinos` | O mesmo, com link para Treinos |

## Telas com dados fictícios

Saúde, Nutrição e Estudos, e os blocos novos de treino, são construídos primeiro só com dados inventados. O
backend vem depois. O PR #130 (banco e API de nutrição) fica parado até lá.

### Duas travas

As telas fictícias só existem se **as duas** condições valem:

1. o front foi compilado (ou está em desenvolvimento) com `VITE_DEMO_MOCKS=1`, desligado por padrão;
2. o usuário da sessão é `demo`, o que `python -m app.demo` cria.

Sem a variável, o código dos mocks **não entra no pacote**. Um usuário de verdade chamado `demo` num build normal
não vê nada.

### Regras

- O código fica só em `frontend/src/mocks/<modulo>/`, com cada página carregada com `lazy`.
- Toda tela (ou bloco) com dado fictício mostra a faixa ou o selo **"Dados fictícios"**.
- Nada chama a API, nada grava em `localStorage`; um botão que salvaria avisa que não salva.
- Um módulo fictício entra no registro só com as duas travas. É uma exceção à regra "módulo só entra em
  `registry.ts` com telas de verdade", que o PR do mecanismo registra no `CLAUDE.md`.
- Nenhum cálculo de dinheiro nos mocks.
- Quando a API de um módulo existir, o PR que liga as telas a ela **apaga** a pasta em `src/mocks/`.

### O que cada um mostra

| Módulo | Telas | Escopo |
|---|---|---|
| Saúde | 30 dias | Passos, sono, peso, frequência em repouso e energia ativa, um valor por dia; peso também digitado. Sem diagnóstico |
| Nutrição | Hoje, Histórico, Favoritos | Como na [0104](0104-nutricao.md): sem meta diária e sem gráfico |
| Estudos | Hoje, Matérias, Sessões | Cronômetro por matéria e meta semanal de horas |
| Treinos | Blocos novos dentro das telas atuais | Como na [0101](0101-treinos.md#novo-escopo-carga-e-recordes) |

A tela "Hoje" juntando os módulos fica para depois. Os ícones são da Lucide, já instalada; nenhuma dependência
nova.

## Dados que já existem

Nada muda no banco nem na API. Favoritos do navegador continuam valendo, porque os endereços são os mesmos.

## Critérios de aceite

- [ ] Dado qualquer endereço atual, ele abre a mesma página, com a seção e a aba marcadas (teste:
  `frontend/e2e/navegacao.spec.ts`).
- [ ] A 375 e 1440 px, toda página é alcançada por cliques a partir da inicial (mesmo teste).
- [ ] Dado um endereço desconhecido, aparece "Página não encontrada" (mesmo teste).
- [ ] Dado um build sem `VITE_DEMO_MOCKS`, o pacote não contém o código dos mocks, e `/saude` mostra "Página não
  encontrada".
- [ ] Dado um build com os mocks e um usuário que não é `demo`, nenhum módulo fictício aparece.

## Entrega

| PR | Conteúdo |
|---|---|
| 1. `docs:` | Esta spec e o novo escopo da 0101 |
| 2. `feat:` navegação | Seções, abas, folha de módulos, página não encontrada e e2e. Fecha a #131 |
| 3. `feat:` mecanismo de mock | Travas, faixa e testes, sem nenhuma tela |
| 4 a 6. `feat:` | Saúde, Nutrição e Estudos fictícios |
| 7. `feat:` | Blocos novos de treino, só no demo |
| Depois | Ligar evolução e sugestão aos treinos de verdade (só front); recordes e distância pedem backend |

## Alternativas descartadas

- **Trilho de módulos com uma coluna de páginas:** Finanças continuaria com 11 abas no celular.
- **Tela "Hoje" como entrada:** adiada; três módulos ainda não têm dado.
- **O backend informar que é demo:** mais forte, mas é backend, que vem depois. A trava de build já deixa o código
  fora do app de uso real.
