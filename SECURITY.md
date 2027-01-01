# Segurança

## Como avisar de uma falha

**Não abra issue pública.** Na aba [Security](https://github.com/leozorzii/zorzi-finance/security), use
**Report a vulnerability**. Se o botão não aparecer, abra uma issue pedindo um contato particular, sem
descrever a falha.

Conte a versão ou o commit, como reproduzir e o que um atacante conseguiria. Use dados inventados. O
projeto é mantido por uma pessoa só, no tempo livre: não há prazo garantido nem recompensa.

## Versões

Só a `main` e a última versão publicada recebem correção.

## Limites conhecidos

- **Não exponha o app na internet nem na rede.** Há login (um usuário, por senha), mas faltam HTTPS e segundo
  fator. Ele foi feito para rodar no seu computador, e o Docker Compose publica a porta só em `127.0.0.1`.
- O limite de tentativas de login vale por aparelho, também pelo `start.ps1 -Tailscale`, e tem um teto global:
  quem alcança o app pode bloquear a entrada por 15 minutos. `python -m app.auth reset-password` destrava.
- O banco não é criptografado. Quem lê os arquivos do seu computador lê os seus dados.

O que falta para publicar está na issue [#15](https://github.com/leozorzii/zorzi-finance/issues/15).

## Se um dado real vazar no repositório

Apagar o arquivo num commit novo **não basta**: ele continua no histórico. Troque imediatamente qualquer
senha ou chave exposta e só depois trate do histórico.
