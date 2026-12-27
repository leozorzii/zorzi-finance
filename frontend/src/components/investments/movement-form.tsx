import { useId, useState, type FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { parseAmount } from '@/lib/money-input'
import type { MovementInput, MovementKind } from '@/types/api'

/** Movimento sem lançamento importado (anterior ao primeiro extrato, por exemplo). */
export function MovementForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean
  onSubmit: (data: MovementInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [kind, setKind] = useState<MovementKind>('contribution')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [closesAll, setClosesAll] = useState(false)
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(amount)
    if (!parsed) return setError('Informe um valor maior que zero, como 500,00.')
    if (!date) return setError('Informe a data.')
    setError('')
    onSubmit({ kind, date, amount: parsed, ...(kind === 'redemption' && closesAll && { closes_all: true }) })
  }

  return (
    <form aria-label="Registrar movimento" onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Tipo" htmlFor={`${id}-kind`}>
          <select
            id={`${id}-kind`}
            value={kind}
            onChange={(event) => setKind(event.target.value as MovementKind)}
            className={controlClass}
          >
            <option value="contribution">Aporte</option>
            <option value="redemption">Resgate</option>
          </select>
        </Field>
        <Field label="Valor (R$)" htmlFor={`${id}-amount`}>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={controlClass}
          />
        </Field>
        <Field label="Data" htmlFor={`${id}-date`}>
          <input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className={controlClass}
          />
        </Field>
      </div>
      {kind === 'redemption' && (
        <>
          <p className="text-xs text-muted-foreground">
            Informe o valor que caiu na conta. Ele sai dos aportes mais antigos primeiro.
          </p>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={closesAll} onChange={(event) => setClosesAll(event.target.checked)} />
            Zerou a caixinha
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          Salvar movimento
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
