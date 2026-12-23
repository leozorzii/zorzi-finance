import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { CategoryBadge } from '@/components/category-chip'
import { StateMessage, primaryButtonClass } from '@/components/field'
import { newRule } from '@/lib/new-rule'
import { RuleEditor } from '@/components/rule-editor'
import { useCategories } from '@/hooks/use-reference-data'
import { deleteRule, fetchRules, reorderRules, saveRule } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import type { Rule } from '@/types/api'

export function RulesPage() {
  const cache = useQueryClient()
  const categories = useCategories()
  const query = useQuery({ queryKey: queryKeys.rules, queryFn: fetchRules })
  const [editing, setEditing] = useState<Rule | null>(null)
  const [notice, setNotice] = useState('')
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onMutate: () => setNotice(''),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: queryKeys.rules })
      setNotice('Regras atualizadas.')
    },
  })
  if (categories.error || query.error) return <StateMessage tone="error">{(categories.error ?? query.error)?.message}</StateMessage>
  if (!categories.data || !query.data) return <StateMessage>Carregando regras…</StateMessage>
  const rules = query.data
  function move(index: number, offset: number) {
    const ids = rules.map(item => item.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + offset, 0, id)
    action.mutate(() => reorderRules(ids))
  }
  return (
    <section className="mx-auto grid max-w-5xl gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Regras</h1>
          <p className="mt-2 text-sm text-muted-foreground">A primeira regra ativa que combina com o lançamento define a categoria nas próximas importações.</p>
        </div>
        <button className={primaryButtonClass} disabled={!categories.data.length} onClick={() => setEditing(newRule(categories.data[0].id))}>Nova regra</button>
      </header>
      {editing && <RuleEditor categories={categories.data} rule={editing} close={saved => {
        setEditing(null)
        if (saved) setNotice('Regra salva.')
      }} />}
      {action.error && <StateMessage tone="error">{action.error.message}</StateMessage>}
      <p className="text-sm text-muted-foreground" role="status">{notice || 'Use as setas para mudar a ordem de aplicação.'}</p>
      {!rules.length && <StateMessage>Nenhuma regra cadastrada.</StateMessage>}
      <ol className="divide-y divide-border rounded-[28px] border border-border bg-card">
        {rules.map((rule, i) => {
          const category = categories.data.find(item => item.id === rule.actions.set_category)
          return (
            <li key={rule.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="flex items-center gap-2">
                <span className="w-6 text-center font-mono text-xs text-muted-foreground">{i+1}</span>
                {[-1, 1].map(d => <button key={d} aria-label={`${d < 0 ? 'Subir' : 'Descer'} ${rule.name}`}
                  className="rounded-full border border-border p-2.5 enabled:hover:bg-secondary disabled:opacity-30"
                  disabled={action.isPending || !rules[i+d]} onClick={() => move(i,d)}>
                  {d < 0 ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                </button>)}
              </div>
              <div className="min-w-0 flex-1 basis-52">
                <h2 className="font-medium wrap-anywhere">{rule.name}</h2>
                <span className="mr-2 text-xs text-muted-foreground">{rule.conditions.length} condição(ões)</span>
                {category && <CategoryBadge {...category} />}
              </div>
              <fieldset disabled={action.isPending} className="flex flex-wrap items-center gap-4 text-sm">
                <button aria-pressed={rule.is_active} aria-label={`Ativar ${rule.name}`} className="min-h-11 rounded-full bg-secondary px-4"
                  onClick={() => action.mutate(() => saveRule({ ...rule, is_active: !rule.is_active }))}>
                  {rule.is_active ? 'Ativa' : 'Inativa'}
                </button>
                <button className="min-h-11" aria-label={`Editar ${rule.name}`} onClick={() => setEditing(rule)}>Editar</button>
                <button className="min-h-11 text-negative" aria-label={`Excluir ${rule.name}`} onClick={() => {
                  if (window.confirm(`Excluir a regra ${rule.name}? O histórico será mantido.`)) action.mutate(() => deleteRule(rule.id))
                }}>Excluir</button>
              </fieldset>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
