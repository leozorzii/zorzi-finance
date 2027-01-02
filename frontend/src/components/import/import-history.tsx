import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { StateMessage, ghostButtonClass } from '@/components/field'
import { useAccounts } from '@/hooks/use-reference-data'
import { fetchImports, undoImport } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDateTime } from '@/lib/format-date'
import { invalidateTransactionData, queryKeys } from '@/lib/query-keys'
import { ItemActions } from '@/components/item-actions'

const fmt = makeFormatters()

export function ImportHistory() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const imports = useQuery({ queryKey: queryKeys.imports, queryFn: fetchImports })
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const undo = useMutation({
    mutationFn: undoImport,
    onSuccess: (result) => {
      setConfirmingId(null)
      setNotice(`Importação desfeita: ${result.removed} lançamento(s) removido(s).`)
      invalidateTransactionData(queryClient)
    },
  })

  const accountName = (id: string) => accounts.data?.find((account) => account.id === id)?.name ?? 'Conta'

  return (
    <section aria-labelledby="historico" className="flex flex-col gap-4">
      <h2 id="historico" className="text-lg font-semibold tracking-[-0.02em]">
        Histórico de importações
      </h2>
      {notice && <StateMessage>{notice}</StateMessage>}
      {undo.isError && <StateMessage tone="error">{undo.error.message}</StateMessage>}
      {imports.isPending ? (
        <StateMessage>Carregando histórico…</StateMessage>
      ) : imports.isError ? (
        <StateMessage tone="error">{imports.error.message}</StateMessage>
      ) : imports.data.length === 0 ? (
        <StateMessage>Nenhuma importação ainda.</StateMessage>
      ) : (
        <ul className="flex flex-col gap-3">
          {imports.data.map((log) => (
            <li
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-border bg-card p-5"
            >
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{log.filename}</span>
                <span className="text-muted-foreground">
                  {accountName(log.account_id)} · {formatDateTime(log.created_at)} · {log.transaction_count}{' '}
                  lançamento(s)
                </span>
                <span className="text-muted-foreground">
                  Saídas {fmt.moneyExact(toNumber(log.total_debit))} · Entradas{' '}
                  {fmt.moneyExact(toNumber(log.total_credit))}
                </span>
              </div>
              <ItemActions item={log.filename}>
                {confirmingId === log.id ? (
                  <div className="flex items-center gap-2" role="group" aria-label="Confirmar desfazer">
                    <span className="text-sm">Apagar este lote?</span>
                    <button
                      type="button"
                      className={ghostButtonClass}
                      disabled={undo.isPending}
                      onClick={() => undo.mutate(log.id)}
                    >
                      Sim, desfazer
                    </button>
                    <button type="button" className={ghostButtonClass} onClick={() => setConfirmingId(null)}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={ghostButtonClass}
                    onClick={() => {
                      setNotice(null)
                      setConfirmingId(log.id)
                    }}
                  >
                    Desfazer
                  </button>
                )}
              </ItemActions>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
