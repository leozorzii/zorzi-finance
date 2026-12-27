import { useId, useState } from 'react'
import { controlClass, primaryButtonClass } from '@/components/field'
import { formatDate } from '@/lib/format-date'
import type { Investment, MovementInput, PendingMovement } from '@/types/api'
import { KIND_LABEL, money } from './format'

/** Lançamentos de RDB importados: o banco não diz a caixinha, então quem diz é o usuário. */
export function PendingList({
  pending,
  boxes,
  busy,
  onConfirm,
}: {
  pending: PendingMovement[]
  boxes: Investment[]
  busy: boolean
  onConfirm: (investmentId: string, data: MovementInput) => void
}) {
  return (
    <section aria-labelledby="pending-title" className="rounded-[28px] border border-border bg-card p-5">
      <h2 id="pending-title" className="m-0 text-base font-semibold">
        Lançamentos esperando confirmação
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {boxes.length === 0
          ? 'O extrato não diz de qual caixinha é cada lançamento. Cadastre uma caixinha para ligá-los.'
          : 'O extrato não diz de qual caixinha é cada um. Escolha e confirme, do mais antigo ao mais novo.'}
      </p>
      <ul className="mt-2 divide-y divide-border">
        {pending.map((item) => (
          <Row key={item.transaction_id} item={item} boxes={boxes} busy={busy} onConfirm={onConfirm} />
        ))}
      </ul>
    </section>
  )
}

function Row({
  item,
  boxes,
  busy,
  onConfirm,
}: {
  item: PendingMovement
  boxes: Investment[]
  busy: boolean
  onConfirm: (investmentId: string, data: MovementInput) => void
}) {
  const id = useId()
  const [chosen, setChosen] = useState('')
  const [closesAll, setClosesAll] = useState(false)
  // Com uma caixinha só, ela já vem escolhida; a confirmação continua sendo do usuário.
  const box = chosen || (boxes.length === 1 ? boxes[0].id : '')
  const label = KIND_LABEL[item.kind].toLowerCase()
  const description = `${label} de ${money(item.amount)} em ${formatDate(item.date)}`

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <span className="min-w-0 break-words tabular-nums">
        <span className="font-medium">
          {KIND_LABEL[item.kind]} · {money(item.amount)}
        </span>
        <span className="block text-muted-foreground">
          {formatDate(item.date)} · {item.account_name}
        </span>
      </span>
      {boxes.length > 0 && (
        <span className="flex flex-wrap items-center gap-3 max-sm:w-full">
          <label htmlFor={id} className="sr-only">
            Caixinha do {description}
          </label>
          <select
            id={id}
            value={box}
            onChange={(event) => setChosen(event.target.value)}
            className={`${controlClass} sm:w-56`}
          >
            <option value="">Escolha a caixinha</option>
            {boxes.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          {item.kind === 'redemption' && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={closesAll} onChange={(event) => setClosesAll(event.target.checked)} />
              Zerou a caixinha
            </label>
          )}
          <button
            type="button"
            disabled={busy || !box}
            aria-label={`Confirmar ${description}`}
            className={primaryButtonClass}
            onClick={() =>
              onConfirm(box, {
                kind: item.kind,
                transaction_id: item.transaction_id,
                ...(closesAll && { closes_all: true }),
              })
            }
          >
            Confirmar
          </button>
        </span>
      )}
    </li>
  )
}
