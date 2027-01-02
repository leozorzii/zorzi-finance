import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { BillPaymentsPanel } from '@/components/bills/bill-payments-panel'
import { CategoryChipSelect } from '@/components/category-chip'
import { DescriptionText } from '@/components/description-text'
import { StateMessage, ghostButtonClass } from '@/components/field'
import { useReviewQueue } from '@/hooks/use-review-queue'
import { useScrollToHash } from '@/hooks/use-scroll-to-hash'
import { linkFixedPayment, updateTransactionCategory } from '@/lib/api-client'
import { displayName } from '@/lib/display-name'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { invalidateTransactionData } from '@/lib/query-keys'

const fmt = makeFormatters()
const money = (value: string) => fmt.moneyExact(toNumber(value))

/** A fila do que espera uma decisão (spec 0140). Nunca diz "nada" sem ter conseguido olhar. */
export function ReviewPage() {
  const queryClient = useQueryClient()
  const queue = useReviewQueue()
  const { categories, transactions, investments, fixed } = queue
  const refresh = () => invalidateTransactionData(queryClient)
  const changeCategory = useMutation({
    mutationFn: ({ id, category }: { id: string; category: string }) =>
      updateTransactionCategory(id, category || null),
    onSettled: refresh,
  })
  const confirmFixed = useMutation({
    mutationFn: ({ id, month, transaction }: { id: string; month: string; transaction: string }) =>
      linkFixedPayment(id, month, transaction),
    onSettled: refresh,
  })

  const transactionsError = categories.error ?? transactions.find((query) => query.error)?.error ?? null
  const transactionsLoading = categories.isPending || transactions.some((query) => query.isPending)
  const fixedError = fixed.find((query) => query.error)?.error ?? null
  // O que fica acima das faturas precisa ter carregado antes de rolar até elas.
  useScrollToHash('faturas', !categories.isLoading && !transactions.some((query) => query.isLoading))

  return (
    <div className="flex flex-col gap-8">
      <header className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Para revisar</h1>
        <p className="mt-1 text-sm text-muted-foreground">O que está esperando uma decisão sua.</p>
        {!queue.loading && !queue.failed && queue.count === 0 && (
          <p role="status" className="mt-2 text-sm font-medium">
            Nada para revisar.
          </p>
        )}
      </header>

      <Part title="Lançamentos a confirmar" id="a-confirmar">
        {changeCategory.isError && <StateMessage tone="error">{changeCategory.error.message}</StateMessage>}
        {transactionsError ? (
          <Failure error={transactionsError} onRetry={queue.retry} />
        ) : transactionsLoading ? (
          <StateMessage>Carregando…</StateMessage>
        ) : queue.pendingTransactions.length === 0 ? (
          <Empty>Nenhum lançamento a confirmar.</Empty>
        ) : (
          <>
            <ul className="divide-y divide-border rounded-[28px] border border-border bg-card px-5">
              {queue.pendingTransactions.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
                  <span className="min-w-0">
                    <DescriptionText description={item.description} bankType={item.bank_type} />
                    <span className="block text-xs text-muted-foreground">{formatDate(item.date)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="font-medium tabular-nums">{money(item.amount)}</span>
                    <CategoryChipSelect
                      id={`review-${item.id}`}
                      label={`Categoria de ${displayName(item.description, item.bank_type)}`}
                      categories={categories.data ?? []}
                      value={item.category_id ?? ''}
                      onChange={(category) => changeCategory.mutate({ id: item.id, category })}
                      allowEmpty
                    />
                  </span>
                </li>
              ))}
            </ul>
            {queue.pendingTotal > queue.pendingTransactions.length && (
              <p className="text-sm text-muted-foreground">
                Mostrando {queue.pendingTransactions.length} de {queue.pendingTotal}; os outros aparecem conforme você
                decide.
              </p>
            )}
          </>
        )}
      </Part>

      <Part title="Pagamentos de fatura" id="faturas">
        <p className="text-sm text-muted-foreground">
          Ligue o pagamento que saiu da conta ao que o cartão recebeu. O app sugere pelo banco, valor e data, e só liga
          o que você confirmar. Ligado ou não, o pagamento fica fora dos relatórios: as compras já contam no cartão.
        </p>
        <BillPaymentsPanel />
      </Part>

      <Part title="Investimentos sem caixinha" id="investimentos">
        {investments.error ? (
          <Failure error={investments.error} onRetry={() => void investments.refetch()} />
        ) : investments.isPending ? (
          <StateMessage>Carregando…</StateMessage>
        ) : queue.movements.length === 0 ? (
          <Empty>Nenhuma aplicação ou resgate esperando.</Empty>
        ) : (
          <>
            <ul className="divide-y divide-border rounded-[28px] border border-border bg-card px-5 text-sm">
              {queue.movements.map((item) => (
                <li key={item.transaction_id} className="flex justify-between gap-3 py-4">
                  <span className="min-w-0 break-words">
                    {item.bank_type}
                    <span className="block text-xs text-muted-foreground">
                      {item.account_name} · {formatDate(item.date)}
                    </span>
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{money(item.amount)}</span>
                </li>
              ))}
            </ul>
            <Link to="/investimentos" className={`${ghostButtonClass} self-start`}>
              Escolher a caixinha em Investir
            </Link>
          </>
        )}
      </Part>

      <Part title="Gastos fixos com lançamento sugerido" id="gastos-fixos">
        {confirmFixed.isError && <StateMessage tone="error">{confirmFixed.error.message}</StateMessage>}
        {fixedError ? (
          <Failure error={fixedError} onRetry={queue.retry} />
        ) : fixed.some((query) => query.isPending) ? (
          <StateMessage>Carregando…</StateMessage>
        ) : queue.fixedItems.length === 0 ? (
          <Empty>Nenhuma sugestão neste mês nem no anterior.</Empty>
        ) : (
          <ul className="divide-y divide-border rounded-[28px] border border-border bg-card px-5 text-sm">
            {queue.fixedItems.map(({ month, item }) => (
              <li key={`${item.expense_id}-${month}`} className="flex flex-col items-start gap-2 py-4">
                <p>
                  <span className="font-medium">{item.name}</span> · {money(item.expected)} · vence em{' '}
                  {formatDate(item.due_date)}
                </p>
                {item.suggestions.map((suggestion) => (
                  <button
                    key={suggestion.id}
                    type="button"
                    className={`${ghostButtonClass} h-auto py-2 text-left`}
                    disabled={confirmFixed.isPending}
                    onClick={() => confirmFixed.mutate({ id: item.expense_id, month, transaction: suggestion.id })}
                  >
                    Confirmar lançamento: {displayName(suggestion.description, suggestion.bank_type)} ·{' '}
                    {money(suggestion.amount)} · {formatDate(suggestion.date)}
                  </button>
                ))}
                <Link to={`/compromissos?mes=${month}`} className="inline-flex min-h-11 items-center underline">
                  Ver o mês
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Part>
    </div>
  )
}

function Part({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="flex scroll-mt-[calc(var(--navbar-h)+1rem)] flex-col gap-3">
      <h2 className="m-0 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Failure({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <StateMessage tone="error">
      {error.message}{' '}
      <button type="button" className="min-h-11 underline" onClick={onRetry}>
        Tentar de novo
      </button>
    </StateMessage>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}
