# 0110: sessão mais longa em aparelho de confiança

- **Issue:** #110
- **Situação:** aceita
- **Muda:** a expiração descrita na [0015](0015-login.md)

## Problema

A sessão acaba depois de 12 h sem uso. Para registrar algo várias vezes ao dia no celular, isso quer dizer
digitar a senha quase toda manhã.

## Proposta

Uma caixa no login, **desmarcada**: "Confiar neste aparelho por 30 dias". A sessão aberta com ela vale 30 dias
desde o login, sem limite de inatividade. Não é renovada pelo uso: no 31º dia a senha é pedida de novo.

A confiança fica na sessão (no servidor), não no navegador: nada além do cookie é guardado no aparelho.

Na tela Trocar senha entra o botão **Sair de todos os aparelhos** (a rota já existia), para encerrar de longe a
sessão de um aparelho perdido. Ele pede confirmação e avisa dos treinos não enviados.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Caixa desmarcada, ou pedido sem o campo | Como antes: 12 h sem uso ou 7 dias |
| Caixa marcada | 30 dias desde o login; cookie com `Max-Age` de 30 dias |
| Sair | Encerra a sessão deste aparelho, confiável ou não |
| Sair de todos os aparelhos | Encerra todas, inclusive as confiáveis e a atual |
| Troca de senha | Encerra todas; a sessão nova deste aparelho continua confiável se a anterior era, com 30 dias a partir da troca |
| `reset-password` e restauração de backup | Encerram todas |
| Limite de tentativas, cookie (`HttpOnly`, `Secure`, `SameSite=Strict`) | Não mudam |

## Dados que já existem

Migração `0015`: coluna `sessions.trusted`, falsa por padrão. As sessões abertas continuam com os prazos antigos.
O `downgrade` apaga a coluna, e todas voltam aos prazos antigos.

## Critérios de aceite

- [x] Sessão confiável sobrevive a 12 h e 7 dias sem uso e acaba aos 30 (`backend/tests/test_auth_api.py`)
- [x] Sessão comum mantém os prazos (`backend/tests/test_auth_api.py`)
- [x] Sair de todos, troca e redefinição de senha encerram a sessão confiável (`test_auth_api.py`); a
  restauração apaga todas as sessões (`test_backup.py`)
- [x] A caixa nasce desmarcada e "sair de todos" pede confirmação (`auth-gate.test.tsx`)

## Alternativas descartadas

- **Aumentar o prazo para todo mundo:** um login num computador emprestado duraria um mês.
- **30 dias renovados a cada uso:** um aparelho perdido e usado por outra pessoa nunca expiraria.
- **Reconhecer o aparelho sozinho (IP, navegador):** adivinhação; a escolha é de quem entra.

## Em aberto

Quem tiver o aparelho desbloqueado vê os dados por até 30 dias: só marque em aparelho com bloqueio de tela. Lista
de sessões por aparelho fica para depois.
