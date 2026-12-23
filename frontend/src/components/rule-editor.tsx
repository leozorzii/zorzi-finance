import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { CategorySelect, Field, StateMessage, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { saveRule, testRule } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import type { Category, Condition, Rule } from '@/types/api'

const textOps = { contains: 'contém', equals: 'é igual a', starts_with: 'começa com', ends_with: 'termina com', regex: 'expressão regular' }
const amountOps = { eq: 'igual a', lt: 'menor que', lte: 'até', gt: 'maior que', gte: 'a partir de' }
const fields = { description: 'Descrição', bank_type: 'Tipo do banco', amount: 'Valor' }
const initial = { field: 'description', op: 'contains', value: '' }

export function RuleEditor({ rule, categories, close, fromPreview = false }: {
  rule: Rule
  categories: Category[]
  close: (saved: boolean) => void
  fromPreview?: boolean
}) {
  const [draft, setDraft] = useState(rule)
  const dialog = useRef<HTMLDialogElement>(null)
  const cache = useQueryClient()
  const test = useMutation({ mutationFn: testRule })
  const save = useMutation({
    mutationFn: saveRule,
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: queryKeys.rules })
      close(true)
    },
  })
  useEffect(() => {
    const modal = dialog.current
    modal?.showModal()
    return () => modal?.close()
  }, [])

  function change(edited: Partial<Rule>) {
    setDraft({ ...draft, ...edited })
    test.reset()
    save.reset()
  }
  function update(index: number, condition: Partial<Condition>) {
    change({ conditions: draft.conditions.map((item, i) => i === index ? { ...item, ...condition } : item) })
  }
  const busy = save.isPending || test.isPending

  return (
    <dialog ref={dialog} onCancel={event => {
      event.preventDefault()
      if (!save.isPending) close(false)
    }} aria-labelledby="editor-title"
      className="m-auto max-h-[90dvh] w-[min(94vw,680px)] rounded-[28px] border border-border bg-card p-5 text-foreground backdrop:bg-foreground/30">
      <form className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        if (e.nativeEvent instanceof SubmitEvent && (e.nativeEvent.submitter as HTMLButtonElement)?.value === 'save') save.mutate(draft)
        else test.mutate(draft)
      }}>
        <h2 id="editor-title" className="text-xl font-semibold">{rule.id ? 'Editar regra' : 'Nova regra'}</h2>
        {fromPreview && <p className="text-sm text-muted-foreground">A regra será salva separadamente, mesmo se cancelar a importação. Esta prévia mantém as categorias exibidas.</p>}
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Field label="Nome da regra" htmlFor="rule-name">
              <input required maxLength={100} id="rule-name" className={controlClass} value={draft.name}
                onChange={e => change({ name: e.target.value })} />
            </Field>
            <Field label="Prioridade" htmlFor="priority">
              <input required type="number" id="priority" min="0" max="2147483647" className={controlClass}
                value={draft.priority} onChange={e => change({ priority: Number(e.target.value) })} />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">Todas as condições precisam valer. A primeira regra ativa vence, começando pela menor prioridade.</p>
          {draft.conditions.map((item, i) => (
            <div key={i} className="grid min-w-0 gap-2 rounded-2xl bg-muted/50 p-3 sm:grid-cols-[1fr_1fr_1.5fr_auto]">
              <select aria-label={`Campo ${i+1}`} className={controlClass} value={item.field}
                onChange={e => update(i, { field: e.target.value, op: e.target.value === 'amount' ? 'eq' : 'contains', value: '' })}>
                {Object.entries(fields).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <select aria-label={`Comparação ${i+1}`} className={controlClass} value={item.op}
                onChange={e => update(i, { op: e.target.value })}>
                {Object.entries(item.field === 'amount' ? amountOps : textOps).map(([key,label]) =>
                  <option key={key} value={key}>{label}</option>)}
              </select>
              <input aria-label={`Valor da condição ${i+1}`} required className={controlClass}
                placeholder={item.field === 'amount' ? 'Ex. -10,50' : 'Texto sem acentos'}
                value={item.value} onChange={e => update(i, { value: item.field === 'amount' ? e.target.value.replace(',', '.') : e.target.value })} />
              {draft.conditions.length > 1 &&
                <button type="button" aria-label={`Remover condição ${i+1}`} className="min-h-11 px-2 text-negative"
                  onClick={() => change({ conditions: draft.conditions.filter((_, index) => index !== i) })}>Remover</button>}
            </div>
          ))}
          <button type="button" className="min-h-10 justify-self-start text-sm font-medium text-bank-ink" onClick={() =>
            change({ conditions: [...draft.conditions, initial] })}>+ Adicionar condição</button>
          <Field label="Aplicar categoria" htmlFor="rule-category">
            <CategorySelect id="rule-category" label="Aplicar categoria" categories={categories}
              value={draft.actions.set_category} onChange={set_category => change({ actions: { set_category } })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.is_active} onChange={e => change({ is_active: e.target.checked })} />Regra ativa
          </label>
        </fieldset>
        {test.data && <p role="status">{test.data.matches} lançamento(s) correspondem às condições, sem considerar outras regras. O histórico será mantido.</p>}
        {(save.error || test.error) && <StateMessage tone="error">{(save.error ?? test.error)?.message}</StateMessage>}
        <div className="flex flex-wrap gap-2">
          <button value="test" className={ghostButtonClass} disabled={busy}>Testar regra</button>
          <button value="save" className={primaryButtonClass} disabled={busy}>Salvar regra</button>
          <button type="button" className="min-h-11 px-3 text-sm" disabled={busy} onClick={() => close(false)}>Cancelar</button>
        </div>
      </form>
    </dialog>
  )
}
