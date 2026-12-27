import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { primaryButtonClass, StateMessage } from '@/components/field'
import { money, percent } from '@/components/investments/format'
import { InvestmentCard } from '@/components/investments/investment-card'
import { InvestmentForm } from '@/components/investments/investment-form'
import { PendingList } from '@/components/investments/pending-list'
import {
  addMovement,
  createInvestment,
  deleteInvestment,
  fetchInvestments,
  refreshRates,
  removeMovement,
  updateInvestment,
} from '@/lib/api-client'
import { formatDate } from '@/lib/format-date'
import { queryKeys } from '@/lib/query-keys'

export function InvestmentsPage() {
  const [creating, setCreating] = useState(false)
  const client = useQueryClient()
  const list = useQuery({ queryKey: queryKeys.investments, queryFn: fetchInvestments })
  // A tela mostra o que já está guardado; a busca no Banco Central corre por fora e, quando
  // termina, manda reler.
  const rates = useQuery({
    queryKey: queryKeys.cdiRates,
    queryFn: async () => {
      const result = await refreshRates()
      await client.invalidateQueries({ queryKey: queryKeys.investments })
      return result
    },
  })
  const change = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    // Também depois de um erro. Um aporte mais antigo pede taxas novas, mas sem esperar por elas:
    // o Banco Central lento não pode travar os botões.
    onSettled: () => {
      void client.invalidateQueries({ queryKey: queryKeys.cdiRates })
      return client.invalidateQueries({ queryKey: queryKeys.investments })
    },
  })
  const run = (action: () => Promise<unknown>) => change.mutateAsync(action)

  const data = list.data

  return (
    <div className="flex flex-col gap-6">
      <header className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Investimentos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Caixinhas atreladas ao CDI. Bruto e líquido são uma estimativa: o valor oficial é o do banco.
        </p>
        {data && (
          <p className="mt-2 text-sm tabular-nums">
            {data.rates.last_date
              ? `Calculado com taxas até ${formatDate(data.rates.last_date)}`
              : 'Ainda não há taxas do CDI guardadas'}
            {data.rates.annual_rate && ` · CDI ${percent(data.rates.annual_rate)} ao ano`}
          </p>
        )}
      </header>

      {rates.data?.message && <StateMessage>{rates.data.message}</StateMessage>}
      {rates.isError && <StateMessage tone="error">{rates.error.message}</StateMessage>}

      {creating ? (
        <section className="rounded-[28px] border border-border bg-card p-5">
          <InvestmentForm
            title="Nova caixinha"
            busy={change.isPending}
            onSubmit={(input) =>
              void run(() => createInvestment(input)).then(
                () => setCreating(false),
                () => {},
              )
            }
            onCancel={() => setCreating(false)}
          />
        </section>
      ) : (
        <div>
          <button type="button" className={primaryButtonClass} onClick={() => setCreating(true)}>
            Nova caixinha
          </button>
        </div>
      )}

      {change.isError && <StateMessage tone="error">{change.error.message}</StateMessage>}

      {list.isPending ? (
        <StateMessage>Carregando investimentos…</StateMessage>
      ) : list.isError ? (
        <StateMessage tone="error">
          {list.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void list.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : (
        <>
          {list.data.items.length === 0 ? (
            <StateMessage>
              Nenhuma caixinha ainda. Cadastre em “Nova caixinha” e depois ligue os aportes e resgates a ela.
            </StateMessage>
          ) : (
            <>
              <ul aria-label="Totais estimados" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                {(
                  [
                    ['Líquido', list.data.totals.net],
                    ['Bruto', list.data.totals.gross],
                    ['Aplicado', list.data.totals.principal],
                    ['IOF', list.data.totals.iof],
                    ['IR', list.data.totals.income_tax],
                  ] as const
                ).map(([label, value]) => (
                  <li
                    key={label}
                    className="min-w-0 rounded-2xl border border-border bg-card px-4 py-3 max-lg:first:col-span-2"
                  >
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold tabular-nums">{money(value)}</p>
                  </li>
                ))}
              </ul>
              <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.data.items.map((item) => (
                  <InvestmentCard
                    key={item.id}
                    item={item}
                    busy={change.isPending}
                    actions={{
                      save: (input) => run(() => updateInvestment(item.id, input)),
                      remove: () => run(() => deleteInvestment(item.id)),
                      add: (input) => run(() => addMovement(item.id, input)),
                      removeMovement: (movementId) => run(() => removeMovement(item.id, movementId)),
                    }}
                  />
                ))}
              </div>
            </>
          )}
          {list.data.pending.length > 0 && (
            <PendingList
              pending={list.data.pending}
              boxes={list.data.items}
              busy={change.isPending}
              onConfirm={(investmentId, input) => void run(() => addMovement(investmentId, input)).catch(() => {})}
            />
          )}
        </>
      )}
    </div>
  )
}
