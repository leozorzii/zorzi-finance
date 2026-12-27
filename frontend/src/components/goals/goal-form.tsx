import { useId, useState, type FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { parseAmount } from '@/lib/money-input'
import type { Category, Goal, GoalInput, GoalKind, GoalPeriod } from '@/types/api'
import { nextVersion, periodStart, startLabel } from './labels'

const KINDS: { value: GoalKind; label: string }[] = [
  { value: 'category', label: 'Limite por categoria' },
  { value: 'total', label: 'Limite total do mês' },
  { value: 'saving', label: 'Meta de aporte (investir por mês)' },
]

/** "2026-11" (campo de mês) vira o dia 1; o campo de data já vem completo. */
const toDate = (value: string) => (value.length === 7 ? `${value}-01` : value)

/** O valor e, se quiser, desde quando ele vale. Serve para criar e para editar. */
export function GoalForm({
  title,
  categories,
  initialAmount = '',
  goal,
  busy,
  onSubmit,
  onCancel,
}: {
  title: string
  /** Só na criação: liga os campos de tipo, categoria e período. */
  categories?: Category[]
  initialAmount?: string
  /** Só na edição. */
  goal?: Goal
  busy: boolean
  onSubmit: (data: GoalInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [kind, setKind] = useState<GoalKind>('category')
  const [categoryId, setCategoryId] = useState('')
  const [chosenPeriod, setPeriod] = useState<GoalPeriod>('month')
  const [amount, setAmount] = useState(initialAmount)
  const [startsOn, setStartsOn] = useState('')
  const [error, setError] = useState('')
  const creating = categories !== undefined
  const period = goal?.period ?? (kind === 'category' ? chosenPeriod : 'month')
  const start = startsOn ? periodStart(period, toDate(startsOn)) : goal?.this_period
  const erased = goal && start && nextVersion(goal.versions, start)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(amount)
    if (!parsed) return setError('Informe um valor maior que zero, como 150,00.')
    if (creating && kind === 'category' && !categoryId) return setError('Escolha a categoria.')
    setError('')
    onSubmit({
      ...(creating && { kind, period, ...(kind === 'category' && { category_id: categoryId }) }),
      amount: parsed,
      ...(startsOn && { starts_on: toDate(startsOn) }),
    })
  }

  return (
    <form aria-label={title} onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {creating && (
          <Field label="Tipo" htmlFor={`${id}-kind`}>
            <select
              id={`${id}-kind`}
              value={kind}
              onChange={(event) => setKind(event.target.value as GoalKind)}
              className={controlClass}
            >
              {KINDS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {creating && kind === 'category' && (
          <>
            <Field label="Categoria" htmlFor={`${id}-category`}>
              <select
                id={`${id}-category`}
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className={controlClass}
              >
                <option value="">Escolha…</option>
                {categories
                  .filter((category) => category.kind === 'expense')
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Período" htmlFor={`${id}-period`}>
              <select
                id={`${id}-period`}
                value={chosenPeriod}
                onChange={(event) => {
                  setPeriod(event.target.value as GoalPeriod)
                  setStartsOn('') // o campo de data muda de formato
                }}
                className={controlClass}
              >
                <option value="month">Por mês</option>
                <option value="week">Por semana (segunda a domingo)</option>
              </select>
            </Field>
          </>
        )}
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
        <Field
          label={period === 'week' ? 'Vale a partir de (semana do dia)' : 'Vale a partir de (mês)'}
          htmlFor={`${id}-start`}
        >
          <input
            id={`${id}-start`}
            type={period === 'week' ? 'date' : 'month'}
            aria-describedby={`${id}-hint`}
            value={startsOn}
            onChange={(event) => setStartsOn(event.target.value)}
            className={controlClass}
          />
        </Field>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Sem data, vale a partir {period === 'week' ? 'desta semana' : 'deste mês'}. Dali em diante, este valor substitui os que já
        existiam; os períodos anteriores continuam como estavam.
      </p>
      {erased && (
        <p role="status" className="text-sm font-medium text-warning">
          Esta meta já tem mudanças planejadas a partir de {startLabel(period, erased.starts_on)}. Ao salvar, elas são
          apagadas, e este valor passa a valer de {startLabel(period, start)} em diante.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          Salvar meta
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
