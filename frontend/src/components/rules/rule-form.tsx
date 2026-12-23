import { useMutation } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useId, useState } from 'react'
import { DescriptionText } from '@/components/description-text'
import { CategorySelect, Field, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { createRule, testRule, updateRule } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { FIELD_LABEL, operatorsFor, parseAmount } from '@/lib/rule-text'
import type { Category, Rule, RuleCondition, RuleField, RuleInput, RuleTestResult } from '@/types/api'

const fmt = makeFormatters()
const BLANK: RuleCondition = { field: 'description', op: 'contains', value: '' }
const isField = (field: unknown): field is RuleField => typeof field === 'string' && field in FIELD_LABEL

/** Uma regra quebrada no banco pode ter qualquer formato: aproveita só o que o formulário entende. */
function editable(conditions: unknown): RuleCondition[] {
  const known = (Array.isArray(conditions) ? conditions : [])
    .filter((item) => item && isField(item.field))
    .map((item) => ({ field: item.field, op: String(item.op ?? ''), value: String(item.value ?? '') }))
  return known.length > 0 ? known : [BLANK]
}

/** Cria (sem `ruleId`) ou edita uma regra, com teste contra os lançamentos já salvos. */
export function RuleForm({
  initial,
  ruleId,
  categories,
  onSaved,
  onCancel,
}: {
  initial: RuleInput
  ruleId?: string
  categories: Category[]
  onSaved: (rule: Rule) => void
  onCancel: () => void
}) {
  const id = useId()
  const [name, setName] = useState(initial.name)
  const [categoryId, setCategoryId] = useState(initial.category_id)
  const [conditions, setConditions] = useState<RuleCondition[]>(() => editable(initial.conditions))

  const payload = (): RuleCondition[] =>
    conditions.map((item) => (item.field === 'amount' ? { ...item, value: parseAmount(item.value) } : item))

  const test = useMutation({ mutationFn: () => testRule(payload(), categoryId || null) })
  const save = useMutation({
    mutationFn: () => {
      const data = { name, conditions: payload(), category_id: categoryId }
      return ruleId ? updateRule(ruleId, data) : createRule(data)
    },
    onSuccess: onSaved,
  })

  function change(index: number, patch: Partial<RuleCondition>) {
    test.reset() // o resultado mostrado era das condições antigas
    setConditions((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  const complete = conditions.every((item) => item.value.trim() && item.op)

  return (
    <form
      aria-label={ruleId ? `Editar regra ${initial.name}` : 'Nova regra'}
      className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-4 text-sm sm:p-6"
      onSubmit={(event) => {
        event.preventDefault()
        if (!save.isPending) save.mutate()
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da regra" htmlFor={`${id}-name`}>
          <input
            id={`${id}-name`}
            className={controlClass}
            value={name}
            maxLength={100}
            required
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Vai para a categoria" htmlFor={`${id}-category`}>
          <CategorySelect
            id={`${id}-category`}
            label="Vai para a categoria"
            categories={categories}
            value={categoryId}
            onChange={(value) => {
              test.reset()
              setCategoryId(value)
            }}
            allowEmpty
            emptyLabel="Escolha uma categoria"
          />
        </Field>
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 text-sm font-medium">Quando o lançamento atender a tudo isto</legend>
        {conditions.map((condition, index) => (
          <div
            key={index}
            role="group"
            aria-label={`Condição ${index + 1}`}
            className="grid grid-cols-[1fr_auto] gap-2 rounded-2xl border border-border p-2 sm:grid-cols-[11rem_13rem_1fr_auto] sm:border-0 sm:p-0"
          >
            <select
              aria-label="Campo"
              className={controlClass}
              value={condition.field}
              onChange={(event) => {
                const field = event.target.value as RuleField
                const keepsOperator = operatorsFor(field).some((item) => item.value === condition.op)
                change(index, { field, op: keepsOperator ? condition.op : operatorsFor(field)[0].value })
              }}
            >
              {Object.entries(FIELD_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Comparação"
              className={`${controlClass} max-sm:order-1 max-sm:col-span-2`}
              value={condition.op}
              onChange={(event) => change(index, { op: event.target.value })}
            >
              {operatorsFor(condition.field).map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <input
              aria-label="Texto ou valor"
              className={`${controlClass} max-sm:order-2 max-sm:col-span-2`}
              value={condition.value}
              maxLength={300}
              inputMode={condition.field === 'amount' ? 'text' : undefined}
              placeholder={condition.field === 'amount' ? '-50,00 (saída é negativa)' : 'Ex.: PADARIA'}
              onChange={(event) => change(index, { value: event.target.value })}
            />
            <button
              type="button"
              aria-label={`Remover condição ${index + 1}`}
              disabled={conditions.length === 1}
              onClick={() => {
                test.reset()
                setConditions((current) => current.filter((_, i) => i !== index))
              }}
              className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-secondary disabled:opacity-30"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            test.reset()
            setConditions((current) => [...current, BLANK])
          }}
          className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full px-3 text-sm text-muted-foreground hover:text-foreground"
        >
          <Plus aria-hidden className="size-4" /> Adicionar condição
        </button>
        <p className="text-xs text-muted-foreground">Maiúsculas e acentos não fazem diferença.</p>
      </fieldset>

      {(test.error ?? save.error) && (
        <p role="alert" className="text-sm text-negative">
          {(test.error ?? save.error)?.message}
        </p>
      )}
      {test.data && <TestResult result={test.data} />}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={ghostButtonClass}
          disabled={!complete}
          onClick={() => {
            save.reset()
            if (!test.isPending) test.mutate()
          }}
        >
          {test.isPending ? 'Testando…' : 'Testar regra'}
        </button>
        <button type="submit" className={primaryButtonClass} disabled={!complete || !name.trim() || !categoryId}>
          {save.isPending ? 'Salvando…' : 'Salvar regra'}
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

function TestResult({ result }: { result: RuleTestResult }) {
  return (
    <div role="status" className="rounded-2xl bg-secondary p-4 text-secondary-foreground">
      <p className="font-medium">
        {result.matched === 0
          ? 'Nenhum lançamento já importado atende a esta regra.'
          : `Atinge ${result.matched} lançamento(s) já importado(s).`}
        {result.matched > 0 && result.already_in_category !== null && (
          <span className="font-normal"> {result.already_in_category} já está(ão) nesta categoria.</span>
        )}
      </p>
      {result.samples.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {result.samples.map((sample) => (
            <li key={sample.id} className="grid grid-cols-[1fr_auto] gap-3">
              <DescriptionText description={sample.description} bankType={sample.bank_type} />
              <span className="text-right tabular-nums">
                {fmt.moneyExact(toNumber(sample.amount))}
                <span className="block text-xs text-muted-foreground">{formatDate(sample.date)}</span>
              </span>
            </li>
          ))}
          {result.matched > result.samples.length && (
            <li className="text-xs text-muted-foreground">e mais {result.matched - result.samples.length}.</li>
          )}
        </ul>
      )}
    </div>
  )
}
