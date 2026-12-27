/*
 * Roda antes de cada arquivo de teste. Numa máquina lenta ou ocupada, a tela demora mais que o
 * 1 s que o `findBy`/`waitFor` espera por padrão. O `testTimeout` (vite.config.ts) é bem maior,
 * para a falha ser a do `findBy`, que diz o que não apareceu.
 */
if (typeof document !== 'undefined') {
  // Só nos testes de tela: os de lógica pura rodam em node e não precisam da biblioteca.
  const { configure } = await import('@testing-library/react')
  configure({ asyncUtilTimeout: 5_000 })
}
