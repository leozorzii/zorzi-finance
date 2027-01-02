# Arquitetura e decisões

Este documento junta **o que foi decidido e por quê**. As regras completas de cada assunto ficam nas
[specs](specs/README.md) e no [CLAUDE.md](../CLAUDE.md); o desenho das tabelas e o fluxo de importação estão no
[README](../README.md#arquitetura).

## O desenho em uma frase

Um monólito pequeno para uma pessoa só: uma API FastAPI com um banco (SQLite no dia a dia, Postgres no Docker) e um
front em React que só exibe o que a API calculou.

```
React (TanStack Query) ──> routers ──> services ──> models ──> SQLite ou Postgres
                                          ^
                              importers (um parser por formato)
```

- **Por que monólito e um worker só:** há um usuário. Alguns trechos (tentativas de login, gravação de treino) usam
  um lock do processo, que é simples e correto enquanto for um processo. Com mais de um worker, precisariam ir para
  o banco.
- **Regras em funções puras** (parsers, motor de regras, ciclo do cartão, rendimento, curvas dos gráficos): são
  testadas sem banco e sem tela.
- **Módulos separados** (finanças e treinos): arquivos próprios em cada camada, e nenhum importa serviço do outro.
  Um módulo novo não arrisca as contas.

## Decisões difíceis

### 1. Reimportar nunca duplica

Os bancos deixam exportar períodos que se sobrepõem. Quando o arquivo traz um identificador por linha, o hash de
deduplicação é conta mais identificador. Quando não traz (fatura do cartão), é conta, data, descrição normalizada,
valor e a ordem de ocorrência no dia, para duas compras iguais continuarem sendo duas.

**Custo aceito:** se o banco mudar o texto de uma linha antiga, ela entra de novo. Por isso cada importação pode
ser desfeita inteira.

### 2. Toda transação tem duas datas

Compra no cartão acontece num dia e sai do bolso no vencimento. Guardar só uma faria o painel ou o fluxo de caixa
mentir. `date` é a da compra; `effective_date` é a do dinheiro (o vencimento da fatura, calculado em um arquivo só,
`services/card_cycle.py`). O pagamento da fatura fica fora dos relatórios em qualquer categoria, senão a compra
contaria duas vezes.

### 3. Mudar uma regra não reescreve o passado

Reaplicar regras ao histórico é uma ação à parte: mostra a prévia, a pessoa escolhe, e pode desfazer. O que foi
categorizado à mão nunca é proposto. O servidor confere cada linha de novo e recusa uma prévia velha.

**Custo aceito:** duas tabelas a mais (`rule_runs`, `rule_run_changes`) e uma reserva de linhas antes de ler,
porque o SQLite ignora `FOR UPDATE`.

### 4. Rota nova já nasce protegida

A API é negada por padrão num middleware ASGI, antes de o corpo ser lido; só login, `/health` e `/ready` são
públicas. Uma dependência do FastAPI em cada rota dependeria de ninguém esquecer, e só rodaria depois de o upload
já ter sido recebido.

## Outras escolhas

| Escolha | Por quê |
|---|---|
| `Decimal` no Python, `NUMERIC(12, 2)` no banco, string na API | `float` erra centavos |
| Somas em centavos inteiros | o SQLite guarda `NUMERIC` como ponto flutuante |
| Os mesmos testes em SQLite e Postgres | o desenvolvimento e o Docker usam bancos diferentes; nada exclusivo de um |
| Texto do banco nunca é alterado | dá para reprocessar um parser e conferir contra o extrato; a nota do usuário fica à parte |
| Arquivo duvidoso é recusado, sem adivinhar | um valor interpretado errado entra calado nos relatórios |
| Treinos gravam no aparelho antes de enviar | a academia não tem sinal; o protocolo aceita reenvio e avisa conflito ([0101](specs/0101-treinos.md)) |
| Sem serviço hospedado | são dados financeiros reais; publicar ainda pede HTTPS e segundo fator (#15) |

## O que este desenho não faz

Vários usuários, vários workers, sincronização entre instalações e importação de PDF. Nenhum é impossível, mas cada
um mudaria uma das premissas acima.
