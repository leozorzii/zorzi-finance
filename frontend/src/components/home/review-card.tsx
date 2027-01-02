import { HomeCard } from './home-card'
import { useReviewQueue } from '@/hooks/use-review-queue'
import { displayName } from '@/lib/display-name'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'

const fmt = makeFormatters()
const money = (value: string) => fmt.moneyExact(toNumber(value))
const SHOWN = 3

/** Quantas coisas esperam uma decisão, e as primeiras delas. */
export function ReviewCard() {
  const queue = useReviewQueue()
  const first = [
    ...queue.pendingTransactions.map((item) => ({
      id: item.id,
      name: displayName(item.description, item.bank_type),
      detail: `A confirmar · ${formatDate(item.date)}`,
      amount: item.amount,
    })),
    ...queue.payments.map(([{ payment }]) => ({
      id: payment.transaction_id,
      name: 'Pagamento de fatura',
      detail: `Ligar ao cartão · ${formatDate(payment.date)}`,
      amount: payment.amount,
    })),
    ...queue.movements.map((item) => ({
      id: item.transaction_id,
      name: item.bank_type,
      detail: `Sem caixinha · ${formatDate(item.date)}`,
      amount: item.amount,
    })),
    ...queue.fixedItems.map(({ month, item }) => ({
      id: `${item.expense_id}-${month}`,
      name: item.name,
      detail: `Confirmar o pagamento · ${formatDate(item.due_date)}`,
      amount: item.expected,
    })),
  ].slice(0, SHOWN)

  return (
    <HomeCard title="Para revisar" to="/revisar" action="Abrir a fila">
      {queue.failed && (
        <p role="alert" className="mt-1 text-sm text-negative">
          Não deu para consultar tudo: pode haver mais.{' '}
          <button type="button" className="min-h-11 underline" onClick={queue.retry}>
            Tentar de novo
          </button>
        </p>
      )}
      {queue.count > 0 ? (
        <>
          <p className="mt-1 text-[34px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">{queue.count}</p>
          {queue.loading && (
            <p role="status" className="text-xs text-muted-foreground">
              Carregando o resto…
            </p>
          )}
          <ul className="mt-1 divide-y divide-border text-sm">
            {first.map((entry) => (
              <li key={entry.id} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 break-words">
                  {entry.name}
                  <span className="block text-xs text-muted-foreground">{entry.detail}</span>
                </span>
                <span className="shrink-0 tabular-nums">{money(entry.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        !queue.failed && (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {queue.loading ? 'Carregando…' : 'Nada para revisar.'}
          </p>
        )
      )}
    </HomeCard>
  )
}
