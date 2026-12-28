import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { StateMessage, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { RuleForm } from '@/components/rules/rule-form'
import { RuleList } from '@/components/rules/rule-list'
import { RuleRunPanel } from '@/components/rules/rule-run-panel'
import { useCategories } from '@/hooks/use-reference-data'
import { deleteRule, fetchRules, reorderRules, updateRule } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import type { Rule, RuleInput } from '@/types/api'

const NEW_RULE: RuleInput = {
  name: '',
  conditions: [{ field: 'description', op: 'contains', value: '' }],
  category_id: '',
}

export function RulesPage() {
  const queryClient = useQueryClient()
  const rules = useQuery({ queryKey: queryKeys.rules, queryFn: fetchRules })
  const categories = useCategories()
  const [editing, setEditing] = useState<Rule | 'new' | null>(null)
  // Quando o elemento com foco some da tela (formulário fechado, regra excluída), o foco vai para
  // o título: sem isso o navegador o devolve ao início da página.
  const heading = useRef<HTMLHeadingElement>(null)
  function closeForm() {
    setEditing(null)
    heading.current?.focus()
  }

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.rules })
    void queryClient.invalidateQueries({ queryKey: queryKeys.ruleRunPreview })
  }
  const reorder = useMutation({
    mutationFn: reorderRules,
    onSuccess: (data) => queryClient.setQueryData(queryKeys.rules, data),
    onSettled: refresh,
  })
  const toggle = useMutation({
    mutationFn: (rule: Rule) => updateRule(rule.id, { is_active: !rule.is_active }),
    onSettled: refresh,
  })
  const remove = useMutation({ mutationFn: (rule: Rule) => deleteRule(rule.id),
    onSuccess: () => heading.current?.focus(),
    onSettled: refresh,
  })
  const failure = reorder.error ?? toggle.error ?? remove.error

  function move(index: number, delta: -1 | 1) {
    const ids = (rules.data ?? []).map((rule) => rule.id)
    ;[ids[index], ids[index + delta]] = [ids[index + delta], ids[index]]
    reorder.mutate(ids)
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.03em] outline-none">
            Regras
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Decidem a categoria de cada lançamento importado. Valem de cima para baixo: a primeira que casar vence.
          </p>
        </div>
        {editing !== 'new' && (
          <button type="button" className={primaryButtonClass} disabled={!categories.data} onClick={() => setEditing('new')}>
            Nova regra
          </button>
        )}
      </header>

      {editing && (
        <RuleForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={
            editing === 'new'
              ? NEW_RULE
              : { name: editing.name, conditions: editing.conditions, category_id: editing.category_id ?? '' }
          }
          ruleId={editing === 'new' ? undefined : editing.id}
          categories={categories.data ?? []}
          onCancel={closeForm}
          onSaved={() => {
            closeForm()
            refresh()
          }}
        />
      )}

      <RuleRunPanel categories={categories.data ?? []} />

      {failure && <StateMessage tone="error">{failure.message}</StateMessage>}
      {rules.isPending || categories.isPending ? (
        <StateMessage>Carregando regras…</StateMessage>
      ) : rules.isError || categories.isError ? (
        <StateMessage tone="error">
          {(rules.error ?? categories.error)?.message}{' '}
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() => {
              void rules.refetch()
              void categories.refetch()
            }}
          >
            Tentar de novo
          </button>
        </StateMessage>
      ) : rules.data.length === 0 ? (
        <StateMessage>Nenhuma regra. Sem regras, os lançamentos entram nas categorias de reserva (de gasto ou de renda).</StateMessage>
      ) : (
        <section aria-label="Lista de regras">
          <RuleList
            rules={rules.data}
            categories={categories.data}
            busy={reorder.isPending || toggle.isPending || remove.isPending}
            onMove={move}
            onToggle={(rule) => toggle.mutate(rule)}
            onEdit={(rule) => {
              setEditing(rule)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onDelete={(rule) => remove.mutate(rule)}
          />
        </section>
      )}
    </div>
  )
}
