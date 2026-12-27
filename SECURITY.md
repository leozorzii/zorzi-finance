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

- **O app não tem login.** Ele foi feito para rodar no seu computador, e o Docker Compose publica as
  portas só em `127.0.0.1`. Quem alcança a porta vê e altera tudo: não o exponha na internet nem na rede.
- O banco não é criptografado. Quem lê os arquivos do seu computador lê os seus dados.

O que falta para publicar está na issue [#15](https://github.com/leozorzii/zorzi-finance/issues/15).

## Se um dado real vazar no repositório

Apagar o arquivo num commit novo **não basta**: ele continua no histórico. Troque imediatamente qualquer
senha ou chave exposta e só depois trate do histórico.
