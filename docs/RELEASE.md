# Publicar uma versão

O changelog é escrito à mão, no próprio PR da mudança, em `[Não lançado]`. Quem fez a mudança sabe
explicá-la melhor do que uma lista de commits.

## Qual número

Enquanto a versão for `0.x`:

- **menor** (`0.1.0` → `0.2.0`): funcionalidade nova ou quebra de compatibilidade;
- **correção** (`0.1.0` → `0.1.1`): só correções.

A `1.0.0` fica para quando o app puder ser publicado com login (issue #15).

## Passo a passo

1. Crie a branch `chore/release-X.Y.Z`.
2. No `CHANGELOG.md`, abra `## [X.Y.Z] - AAAA-MM-DD` logo abaixo de `[Não lançado]`, mova os itens para lá
   e atualize os links do rodapé.
3. Atualize a versão nos dois projetos (os comandos também acertam os lockfiles):

   ```powershell
   cd backend;  uv version X.Y.Z
   cd ..\frontend;  npm version X.Y.Z --no-git-tag-version
   ```

4. Abra o PR `chore: versão X.Y.Z` e faça o merge com o CI verde.
5. Marque o commit do merge e envie a tag:

   ```powershell
   git switch main; git pull
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

O workflow `Release` confere se a tag está na `main` e se tag, changelog, backend e frontend dizem a mesma
versão. Se algo não bater, ele falha e nada é publicado: apague a tag, corrija por PR e marque de novo.
