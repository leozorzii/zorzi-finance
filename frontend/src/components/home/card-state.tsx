/** Carregando ou erro dentro de um bloco: um bloco que falha não derruba os outros. */
export function CardState({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  if (!error) {
    return (
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        Carregando…
      </p>
    )
  }
  return (
    <p role="alert" className="mt-2 text-sm text-negative">
      {error.message}{' '}
      <button type="button" className="min-h-11 underline" onClick={onRetry}>
        Tentar de novo
      </button>
    </p>
  )
}
