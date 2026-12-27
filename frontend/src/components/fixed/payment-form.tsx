import { useId, useState, type FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { parseAmount } from '@/lib/money-input'
import type { PaymentInput } from '@/types/api'

/** Pagamento sem lançamento importado (dinheiro, outro banco, extrato ainda não importado). */
export function PaymentForm({
  expected,
  busy,
  onSubmit,
  onCancel,
}: {
  expected: string
  busy: boolean
  onSubmit: (data: PaymentInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [amount, setAmount] = useState(expected.replace('.', ','))
  const [paidOn, setPaidOn] = useState('')
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(amount)
    if (!parsed) return setError('Informe um valor maior que zero, como 99,90.')
    setError('')
    onSubmit({ amount: parsed, ...(paidOn && { paid_on: paidOn }) })
  }

  return (
    <form aria-label="Marcar como pago" onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Valor pago (R$)" htmlFor={`${id}-amount`}>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={controlClass}
          />
        </Field>
        <Field label="Data do pagamento" htmlFor={`${id}-date`}>
          <input
            id={`${id}-date`}
            type="date"
            value={paidOn}
            onChange={(event) => setPaidOn(event.target.value)}
            className={controlClass}
          />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        Sem data, vale o vencimento (ou hoje, se ele ainda não chegou). Isto não cria lançamento: o gasto do mês só muda
        com o que for importado.
      </p>
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          Salvar pagamento
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
