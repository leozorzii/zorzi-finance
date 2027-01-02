import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { StateMessage } from '@/components/field'
import { useAccounts } from '@/hooks/use-reference-data'
import { fetchImports, undoImport } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDateTime } from '@/lib/format-date'
import { invalidateTransactionData, queryKeys } from '@/lib/query-keys'
import { ConfirmButton } from '@/components/confirm-button'
import { ItemActions } from '@/components/item-actions'

const fmt = makeFormatters()

export function ImportHistory() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const imports = useQuery({ queryKey: queryKeys.imports, queryFn: fetchImports })
  const [notice, setNotice] = useState<string | null>(null)

  const undo = useMutation({
    mutationFn: undoImport,
    onSuccess: (result) => {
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
                <ConfirmButton
                  label="Desfazer"
                  question="Apagar este lote?"
                  confirmLabel="Sim, desfazer"
                  disabled={undo.isPending}
                  onConfirm={() => {
                    setNotice(null)
                    undo.mutate(log.id)
                  }}
                />
              </ItemActions>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
