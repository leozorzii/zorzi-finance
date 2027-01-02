import { TriangleAlert } from 'lucide-react'
import { useId, useState } from 'react'
import { ConfirmButton } from '@/components/confirm-button'
import { ghostButtonClass } from '@/components/field'
import { formatDate } from '@/lib/format-date'
import type { Investment, InvestmentInput, MovementInput } from '@/types/api'
import { KIND_LABEL, money, percent } from './format'
import { InvestmentForm } from './investment-form'
import { MovementForm } from './movement-form'
import { ItemActions } from '@/components/item-actions'

export interface InvestmentActions {
  save: (data: InvestmentInput) => Promise<unknown>
  remove: () => Promise<unknown>
  add: (data: MovementInput) => Promise<unknown>
  removeMovement: (movementId: string) => Promise<unknown>
}

export function InvestmentCard({
  item,
  busy,
  actions,
}: {
  item: Investment
  busy: boolean
  actions: InvestmentActions
}) {
  const titleId = useId()
  const [form, setForm] = useState<'edit' | 'movement' | null>(null)
  const close = () => setForm(null)
  // Só fecha se salvou; o erro aparece no alto da página e o que foi digitado fica.
  const run = (action: Promise<unknown>) => void action.then(close, () => {})

  return (
    <article
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-4 rounded-[28px] border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="m-0 min-w-0 break-words text-[17px] font-semibold tracking-[-0.02em]">
          {item.name}
        </h2>
        <span className="text-sm text-muted-foreground">{percent(item.cdi_percent)} do CDI</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 tabular-nums">
        <div>
          <dt className="text-xs text-muted-foreground">Líquido estimado</dt>
          <dd className="text-2xl font-semibold tracking-[-0.03em]">{money(item.net)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Bruto estimado</dt>
          <dd className="text-2xl font-semibold tracking-[-0.03em] text-muted-foreground">{money(item.gross)}</dd>
        </div>
        <Small label="Aplicado" value={money(item.principal)} />
        <Small label="Rendimento bruto" value={money(item.earnings)} />
        <Small label="IOF" value={money(item.iof)} />
        <Small label="IR" value={money(item.income_tax)} />
      </dl>

      {item.missing_rates && (
        <Warning>Faltam taxas do CDI para parte do período: o rendimento está incompleto.</Warning>
      )}

      {item.lots.length > 0 && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer content-center font-medium">
            Por aporte ({item.lots.length})
          </summary>
          <ul className="divide-y divide-border tabular-nums">
            {item.lots.map((lot, index) => (
              <li key={`${lot.date}-${index}`} className="py-2">
                <p className="font-medium">
                  {formatDate(lot.date)} · {money(lot.principal)}
                </p>
                <p className="text-muted-foreground">
                  Bruto {money(lot.gross)} · líquido {money(lot.net)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {lot.days} dias · IR {percent(lot.income_tax_percent)} ({money(lot.income_tax)}) · IOF {money(lot.iof)}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {item.movements.length > 0 && (
        <details className="text-sm" open={item.movements.some((movement) => movement.shortfall) || undefined}>
          <summary className="min-h-11 cursor-pointer content-center font-medium">
            Aportes e resgates ({item.movements.length})
          </summary>
          <ul className="divide-y divide-border tabular-nums">
            {item.movements.map((movement) => {
              const description = `${KIND_LABEL[movement.kind].toLowerCase()} de ${money(movement.amount)} em ${formatDate(movement.date)}`
              return (
                <li key={movement.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    {KIND_LABEL[movement.kind]} · {money(movement.amount)}
                    <span className="block text-xs text-muted-foreground">
                      {formatDate(movement.date)} · {movement.linked ? 'do extrato' : 'manual'}
                      {movement.closes_all && ' · zerou a caixinha'}
                    </span>
                  </span>
                  <ConfirmButton
                    label="Remover"
                    ariaLabel={`Remover ${description}`}
                    question="Remover este movimento?"
                    confirmLabel="Sim, remover"
                    disabled={busy}
                    onConfirm={() => run(actions.removeMovement(movement.id))}
                  />
                  {movement.shortfall && (
                    <Warning>
                      Este resgate passou {money(movement.shortfall)} do saldo estimado. Confira se falta algum aporte.
                    </Warning>
                  )}
                </li>
              )
            })}
          </ul>
        </details>
      )}

      {form === 'edit' ? (
        <InvestmentForm
          title={`Editar ${item.name}`}
          initial={item}
          busy={busy}
          onSubmit={(data) => run(actions.save(data))}
          onCancel={close}
        />
      ) : form === 'movement' ? (
        <MovementForm busy={busy} onSubmit={(data) => run(actions.add(data))} onCancel={close} />
      ) : (
        <div className="mt-auto flex flex-wrap gap-2">
          <button
            type="button"
            aria-label={`Registrar movimento em ${item.name}`}
            className={ghostButtonClass}
            onClick={() => setForm('movement')}
          >
            Registrar movimento
          </button>
          <ItemActions item={item.name}>
            <button
              type="button"
              aria-label={`Editar ${item.name}`}
              className={ghostButtonClass}
              onClick={() => setForm('edit')}
            >
              Editar
            </button>
            <ConfirmButton
              label="Excluir"
              ariaLabel={`Excluir ${item.name}`}
              question="Excluir a caixinha e seus movimentos? Os lançamentos ficam."
              confirmLabel="Sim, excluir"
              disabled={busy}
              onConfirm={() => run(actions.remove())}
            />
          </ItemActions>
        </div>
      )}
    </article>
  )
}

function Small({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  )
}

/** Aviso com ícone e texto: nunca só a cor. */
function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex w-full items-start gap-2 text-sm text-warning">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
