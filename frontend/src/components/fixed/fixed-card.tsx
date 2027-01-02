import { CircleCheck, CircleDashed, CircleX, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { CategoryBadge } from '@/components/category-chip'
import { ConfirmButton } from '@/components/confirm-button'
import { ghostButtonClass } from '@/components/field'
import { displayName } from '@/lib/display-name'
import { formatDate } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import type {
  Category,
  FixedExpenseInput,
  FixedOccurrence,
  FixedStatus,
  LinkedTransaction,
  PaymentInput,
} from '@/types/api'
import { FixedForm } from './fixed-form'
import { money } from './money'
import { PaymentForm } from './payment-form'
import { ItemActions } from '@/components/item-actions'

/** Estado sempre com texto e ícone, nunca só a cor. */
const STATUS: Record<FixedStatus, { label: string; icon: LucideIcon; className: string }> = {
  expected: { label: 'Previsto', icon: CircleDashed, className: 'text-muted-foreground' },
  overdue: { label: 'Vencido', icon: CircleX, className: 'text-negative' },
  paid: { label: 'Pago', icon: CircleCheck, className: 'text-positive' },
}

export interface FixedActions {
  save: (data: FixedExpenseInput) => Promise<unknown>
  end: () => Promise<unknown>
  pay: (data: PaymentInput) => Promise<unknown>
  unpay: () => Promise<unknown>
  link: (transactionId: string) => Promise<unknown>
}

export function FixedCard({
  item,
  month,
  closed,
  categories,
  busy,
  actions,
}: {
  item: FixedOccurrence
  month: string
  /** Mês que já passou: a mudança valeria a partir de hoje, então não se edita por aqui. */
  closed: boolean
  categories: Category[]
  busy: boolean
  actions: FixedActions
}) {
  const titleId = useId()
  const [form, setForm] = useState<'edit' | 'pay' | null>(null)
  const status = STATUS[item.status]
  const Icon = status.icon
  const { payment } = item
  const close = () => setForm(null)
  // Só fecha se salvou; o erro aparece no alto da página e o que foi digitado fica.
  const run = (action: Promise<unknown>) => void action.then(close, () => {})

  return (
    <article
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-3 rounded-[28px] border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="m-0 min-w-0 break-words text-[17px] font-semibold tracking-[-0.02em]">
          {item.name}
        </h2>
        <CategoryBadge name={item.category.name} color={item.category.color} />
      </div>
      <p className="tabular-nums">
        <span className="text-2xl font-semibold tracking-[-0.03em]">{money(payment?.amount ?? item.expected)}</span>{' '}
        {payment && payment.amount !== item.expected && (
          <span className="text-sm text-muted-foreground">previsto {money(item.expected)}</span>
        )}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <span className={cn('inline-flex items-center gap-1.5 font-medium', status.className)}>
          <Icon aria-hidden className="size-4" />
          {status.label}
        </span>
        <span className="tabular-nums text-muted-foreground">
          {payment ? `Pago em ${formatDate(payment.paid_on)}` : `Vence em ${formatDate(item.due_date)}`}
        </span>
      </div>

      {payment?.transaction && (
        <p className="text-sm text-muted-foreground">
          Lançamento: <Transaction transaction={payment.transaction} />
        </p>
      )}

      {item.suggestions.length > 0 && (
        <div className="rounded-2xl bg-secondary p-3 text-sm">
          <p className="font-medium">É um destes lançamentos?</p>
          <ul className="divide-y divide-border">
            {item.suggestions.map((suggestion) => (
              <li key={suggestion.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 break-words">
                  <Transaction transaction={suggestion} />
                </span>
                <button
                  type="button"
                  disabled={busy}
                  className={ghostButtonClass}
                  aria-label={`Confirmar lançamento de ${formatDate(suggestion.date)}, ${money(suggestion.amount)}, para ${item.name}`}
                  onClick={() => run(actions.link(suggestion.id))}
                >
                  Confirmar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {form === 'edit' ? (
        <FixedForm
          title={`Editar ${item.name}`}
          categories={categories}
          initial={item}
          initialMonth={month}
          busy={busy}
          onSubmit={(data) => run(actions.save(data))}
          onCancel={close}
        />
      ) : form === 'pay' ? (
        <PaymentForm expected={item.expected} busy={busy} onSubmit={(data) => run(actions.pay(data))} onCancel={close} />
      ) : (
        <div className="mt-auto flex flex-wrap gap-2">
          {!payment && (
            <button
              type="button"
              aria-label={`Marcar como pago: ${item.name}`}
              className={ghostButtonClass}
              onClick={() => setForm('pay')}
            >
              Marcar como pago
            </button>
          )}
          {(payment || (!closed && !item.ended)) && (
            <ItemActions item={item.name}>
              {payment && (
                <ConfirmButton
                  label="Desmarcar"
                  ariaLabel={`Desmarcar pagamento de ${item.name}`}
                  question="Voltar este mês para em aberto?"
                  confirmLabel="Sim, desmarcar"
                  disabled={busy}
                  onConfirm={() => run(actions.unpay())}
                />
              )}
              {!closed && !item.ended && (
                <>
                  <button
                    type="button"
                    aria-label={`Editar ${item.name}`}
                    className={ghostButtonClass}
                    onClick={() => setForm('edit')}
                  >
                    Editar
                  </button>
                  <ConfirmButton
                    label="Encerrar"
                    ariaLabel={`Encerrar ${item.name}`}
                    question="Encerrar a partir do mês atual?"
                    confirmLabel="Sim, encerrar"
                    disabled={busy}
                    onConfirm={() => run(actions.end())}
                  />
                </>
              )}
            </ItemActions>
          )}
        </div>
      )}
    </article>
  )
}

function Transaction({ transaction }: { transaction: LinkedTransaction }) {
  return (
    <span title={transaction.description || undefined} className="tabular-nums">
      {displayName(transaction.description, transaction.bank_type)} · {formatDate(transaction.date)} ·{' '}
      {money(transaction.amount)} · {transaction.account_name}
    </span>
  )
}
