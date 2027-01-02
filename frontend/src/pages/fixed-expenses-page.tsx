import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { primaryButtonClass, StateMessage } from '@/components/field'
import { FixedCard } from '@/components/fixed/fixed-card'
import { FixedForm } from '@/components/fixed/fixed-form'
import { money } from '@/components/fixed/money'
import { MonthPicker } from '@/components/month-picker'
import { useCategories } from '@/hooks/use-reference-data'
import {
  createFixedExpense,
  endFixedExpense,
  fetchFixedExpenses,
  linkFixedPayment,
  payFixedExpense,
  unpayFixedExpense,
  updateFixedExpense,
} from '@/lib/api-client'
import { monthRange } from '@/lib/month-range'
import { queryKeys } from '@/lib/query-keys'

export function FixedExpensesPage() {
  // O mês fica no endereço (?mes=2026-11), como na visão geral.
  const [params, setParams] = useSearchParams()
  const monthParam = params.get('mes')
  const month = monthParam && monthRange(monthParam) ? monthParam : null
  const [creating, setCreating] = useState(false)
  const client = useQueryClient()
  const list = useQuery({ queryKey: queryKeys.fixedExpenses(month), queryFn: () => fetchFixedExpenses(month) })
  const categories = useCategories()

  const change = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    // Também depois de um erro: um "não está mais disponível" pede a lista nova.
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.fixedExpensesAll }),
  })
  const run = (action: () => Promise<unknown>) => change.mutateAsync(action)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Gastos fixos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Contas que se repetem fora da fatura do cartão. Marcar como pago não soma nada ao gasto do mês: quem conta é o
            lançamento importado.
          </p>
        </div>
        <MonthPicker
          label="Mês dos gastos fixos"
          value={month ?? list.data?.month ?? ''}
          onChange={(next) =>
            setParams(
              (current) => {
                const updated = new URLSearchParams(current)
                if (next) updated.set('mes', next)
                else updated.delete('mes')
                return updated
              },
              { replace: true },
            )
          }
        />
      </header>

      {creating ? (
        <section className="rounded-[28px] border border-border bg-card p-5">
          <FixedForm
            title="Novo gasto fixo"
            categories={categories.data ?? []}
            busy={change.isPending}
            onSubmit={(data) =>
              void run(() => createFixedExpense(data)).then(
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
            Novo gasto fixo
          </button>
        </div>
      )}

      {change.isError && <StateMessage tone="error">{change.error.message}</StateMessage>}
      {categories.isError && <StateMessage tone="error">{categories.error.message}</StateMessage>}

      {list.isPending ? (
        <StateMessage>Carregando gastos fixos…</StateMessage>
      ) : list.isError ? (
        <StateMessage tone="error">
          {list.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void list.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : list.data.items.length === 0 ? (
        <StateMessage>
          Nenhum gasto fixo neste mês. Cadastre academia, plano de celular e afins em “Novo gasto fixo”.
        </StateMessage>
      ) : (
        <>
          <ul aria-label="Totais do mês" className="grid gap-3 sm:grid-cols-3">
            {[
              ['Previsto', list.data.expected_total],
              ['Pago', list.data.paid_total],
              ['Falta pagar', list.data.open_total],
            ].map(([label, value]) => (
              <li key={label} className="rounded-2xl border border-border bg-card px-4 py-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-lg font-semibold tabular-nums">{money(value)}</p>
              </li>
            ))}
          </ul>
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.data.items.map((item) => {
              const id = item.expense_id
              const shown = list.data.month
              return (
                <FixedCard
                  // O mês entra na chave para um formulário aberto não passar de um mês a outro.
                  key={`${id}-${shown}`}
                  item={item}
                  month={shown}
                  closed={list.data.closed}
                  categories={categories.data ?? []}
                  busy={change.isPending}
                  actions={{
                    save: (data) => run(() => updateFixedExpense(id, data)),
                    end: () => run(() => endFixedExpense(id)),
                    pay: (data) => run(() => payFixedExpense(id, shown, data)),
                    unpay: () => run(() => unpayFixedExpense(id, shown)),
                    link: (transactionId) => run(() => linkFixedPayment(id, shown, transactionId)),
                  }}
                />
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
