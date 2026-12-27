import { useId, useState, type FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { parseAmount } from '@/lib/money-input'
import type { Category, FixedExpenseInput, FixedOccurrence } from '@/types/api'

/** Serve para criar e para editar (com `initial`). */
export function FixedForm({
  title,
  categories,
  initial,
  initialMonth = '',
  busy,
  onSubmit,
  onCancel,
}: {
  title: string
  categories: Category[]
  initial?: FixedOccurrence
  /** Na edição, o mês que está na tela: os valores preenchidos são os dele. */
  initialMonth?: string
  busy: boolean
  onSubmit: (data: FixedExpenseInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [name, setName] = useState(initial?.name ?? '')
  const [categoryId, setCategoryId] = useState(initial?.category.id ?? '')
  const [amount, setAmount] = useState(initial?.expected.replace('.', ',') ?? '')
  const [dueDay, setDueDay] = useState(initial ? String(initial.due_day) : '')
  const [startsOn, setStartsOn] = useState(initialMonth)
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(amount)
    const day = Number(dueDay)
    if (!name.trim()) return setError('Dê um nome ao gasto.')
    if (!categoryId) return setError('Escolha a categoria.')
    if (!parsed) return setError('Informe um valor maior que zero, como 99,90.')
    if (!/^\d{1,2}$/.test(dueDay) || day < 1 || day > 31) return setError('O dia do vencimento vai de 1 a 31.')
    setError('')
    onSubmit({
      name: name.trim(),
      category_id: categoryId,
      amount: parsed,
      due_day: day,
      ...(startsOn && { starts_on: `${startsOn}-01` }),
    })
  }

  return (
    <form aria-label={title} onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" htmlFor={`${id}-name`}>
          <input
            id={`${id}-name`}
            value={name}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            className={controlClass}
          />
        </Field>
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
        <Field label="Valor previsto (R$)" htmlFor={`${id}-amount`}>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={controlClass}
          />
        </Field>
        <Field label="Dia do vencimento" htmlFor={`${id}-day`}>
          <input
            id={`${id}-day`}
            inputMode="numeric"
            autoComplete="off"
            aria-describedby={`${id}-hint`}
            value={dueDay}
            onChange={(event) => setDueDay(event.target.value)}
            className={controlClass}
          />
        </Field>
        <Field label="Vale a partir de (mês)" htmlFor={`${id}-start`}>
          <input
            id={`${id}-start`}
            type="month"
            aria-describedby={`${id}-hint`}
            value={startsOn}
            onChange={(event) => setStartsOn(event.target.value)}
            className={controlClass}
          />
        </Field>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Em meses curtos, o vencimento cai no último dia. Sem mês, vale a partir do atual; valor e vencimento dos meses
        anteriores continuam como estavam. Mudar o valor ou o vencimento substitui as mudanças já marcadas para depois.
      </p>
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          Salvar gasto fixo
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
