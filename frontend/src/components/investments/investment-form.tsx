import { useId, useState, type FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { parseAmount } from '@/lib/money-input'
import type { InvestmentInput } from '@/types/api'

export function InvestmentForm({
  title,
  initial,
  busy,
  onSubmit,
  onCancel,
}: {
  title: string
  initial?: InvestmentInput
  busy: boolean
  onSubmit: (data: InvestmentInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [name, setName] = useState(initial?.name ?? '')
  const [percent, setPercent] = useState(initial?.cdi_percent.replace(/\.00$/, '').replace('.', ',') ?? '100')
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(percent.replace('%', ''))
    if (!name.trim()) return setError('Dê um nome à caixinha.')
    if (!parsed) return setError('Informe o percentual do CDI, como 100 ou 110,5.')
    setError('')
    onSubmit({ name: name.trim(), cdi_percent: parsed })
  }

  return (
    <form aria-label={title} onSubmit={submit} noValidate className="flex flex-col gap-3">
      <h2 className="m-0 text-base font-semibold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" htmlFor={`${id}-name`}>
          <input
            id={`${id}-name`}
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={controlClass}
          />
        </Field>
        <Field label="Percentual do CDI (%)" htmlFor={`${id}-percent`}>
          <input
            id={`${id}-percent`}
            inputMode="decimal"
            autoComplete="off"
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
            className={controlClass}
          />
        </Field>
      </div>
      {initial && (
        <p className="text-xs text-muted-foreground">Mudar o percentual recalcula a caixinha desde o primeiro aporte.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          Salvar caixinha
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
