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

/** O que o formulário está fazendo: editar uma regra, ou criar uma (já com a categoria escolhida). */
export type RuleEditing = Rule | { categoryId: string } | null

const isRule = (editing: RuleEditing): editing is Rule => editing !== null && 'id' in editing

/** As regras na ordem em que valem, o formulário e o "reaplicar ao histórico". Fica em Categorias. */
export function RulesSection({
  editing,
  onEditingChange: setEditing,
  defaultOpen = false,
}: {
  editing: RuleEditing
  onEditingChange: (editing: RuleEditing) => void
  /** A lista de ordem nasce fechada; `/categorias#regras` a abre. */
  defaultOpen?: boolean
}) {
  const queryClient = useQueryClient()
  const rules = useQuery({ queryKey: queryKeys.rules, queryFn: fetchRules })
  const categories = useCategories()
  const [open, setOpen] = useState(defaultOpen)
  // O endereço pode passar a pedir as regras com a página já aberta. Depois disso dá para fechar.
  const [asked, setAsked] = useState(defaultOpen)
  if (asked !== defaultOpen) {
    setAsked(defaultOpen)
    if (defaultOpen) setOpen(true)
  }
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
    <section
      id="regras"
      aria-labelledby="regras-titulo"
      className="flex scroll-mt-[calc(var(--navbar-h)+1rem)] flex-col gap-4"
    >
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 id="regras-titulo" ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
            Regras
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Decidem a categoria de cada lançamento importado. Valem de cima para baixo: a primeira que casar vence.
          </p>
        </div>
        <button
          type="button"
          className={primaryButtonClass}
          disabled={!categories.data}
          onClick={() => setEditing({ categoryId: '' })}
        >
          Nova regra
        </button>
      </header>

      {editing && (
        <RuleForm
          key={isRule(editing) ? editing.id : `nova-${editing.categoryId}`}
          initial={
            isRule(editing)
              ? { name: editing.name, conditions: editing.conditions, category_id: editing.category_id ?? '' }
              : { ...NEW_RULE, category_id: editing.categoryId }
          }
          ruleId={isRule(editing) ? editing.id : undefined}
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
        <div className="flex flex-col gap-3">
          <button
            type="button"
            className={`${ghostButtonClass} self-start`}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Esconder a ordem das regras' : `Ver a ordem das regras (${rules.data.length})`}
          </button>
          {open && (
            <div role="region" aria-label="Lista de regras">
              <RuleList
                rules={rules.data}
                categories={categories.data}
                busy={reorder.isPending || toggle.isPending || remove.isPending}
                onMove={move}
                onToggle={(rule) => toggle.mutate(rule)}
                onEdit={setEditing}
                onDelete={(rule) => remove.mutate(rule)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  )
}
