import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { CategoryForm } from '@/components/categories/category-form'
import { RulesSection, type RuleEditing } from '@/components/rules/rules-section'
import { CategoryBadge } from '@/components/category-chip'
import { ConfirmButton } from '@/components/confirm-button'
import { ghostButtonClass, primaryButtonClass, StateMessage } from '@/components/field'
import { useCategories } from '@/hooks/use-reference-data'
import { createCategory, deleteCategory, fetchRules, updateCategory } from '@/lib/api-client'
import { invalidateCategoryData, queryKeys } from '@/lib/query-keys'
import { describeCondition } from '@/lib/rule-text'
import type { Category, CategoryInput, Rule } from '@/types/api'

const KINDS: { kind: Category['kind']; title: string; hint: string }[] = [
  { kind: 'expense', title: 'Gasto', hint: 'Entram no painel e nas metas.' },
  { kind: 'income', title: 'Renda', hint: 'Dinheiro que entra.' },
  { kind: 'transfer', title: 'Transferência', hint: 'Fora dos relatórios.' },
  { kind: 'investment', title: 'Investimento', hint: 'Fora dos gastos; conta nas metas de aporte.' },
  { kind: 'pending', title: 'A confirmar', hint: 'Fora dos relatórios até você decidir.' },
]

export function CategoriesPage() {
  const client = useQueryClient()
  const categories = useCategories()
  const rules = useQuery({ queryKey: queryKeys.rules, queryFn: fetchRules })
  const [editingRule, setEditingRule] = useState<RuleEditing>(null)
  const { hash } = useLocation()
  const toRules = hash === '#regras'
  // O roteador não rola até o `#`: quem chega por um endereço antigo de regras desce até elas.
  const ready = categories.isSuccess
  useEffect(() => {
    if (toRules && ready) document.getElementById('regras')?.scrollIntoView()
  }, [toRules, ready])
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  // Quando o elemento com foco some da tela, o foco vai para o título.
  const heading = useRef<HTMLHeadingElement>(null)
  const refresh = () => invalidateCategoryData(client)

  const save = useMutation({
    mutationFn: (data: CategoryInput) =>
      editing === 'new' || editing === null ? createCategory(data) : updateCategory(editing.id, data),
    onSuccess: () => {
      close()
      refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (category: Category) => deleteCategory(category.id),
    onSuccess: (_, removed) => {
      setEditing((current) => (current !== 'new' && current?.id === removed.id ? null : current))
      heading.current?.focus()
    },
    onSettled: refresh,
  })

  function open(target: Category | 'new') {
    save.reset()
    remove.reset()
    setEditing(target)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function close() {
    setEditing(null)
    heading.current?.focus()
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.03em] outline-none">
            Categorias e regras
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Uma categoria nova é de gasto. Para os lançamentos entrarem nela, crie uma regra ou escolha à mão.
          </p>
        </div>
        {editing !== 'new' && (
          <button type="button" className={primaryButtonClass} onClick={() => open('new')}>
            Nova categoria
          </button>
        )}
      </header>

      {editing && (
        <CategoryForm
          key={editing === 'new' ? 'new' : editing.id}
          title={editing === 'new' ? 'Nova categoria' : `Editar ${editing.name}`}
          initial={
            editing === 'new' ? { name: '', color: 'tag-1' } : { name: editing.name, color: editing.color ?? 'neutral' }
          }
          busy={save.isPending}
          error={save.error?.message ?? null}
          onSubmit={(data) => save.mutate(data)}
          onCancel={close}
        />
      )}

      {remove.isError && <StateMessage tone="error">{remove.error.message}</StateMessage>}

      {categories.isPending ? (
        <StateMessage>Carregando categorias…</StateMessage>
      ) : categories.isError ? (
        <StateMessage tone="error">
          {categories.error.message}{' '}
          <button type="button" className={ghostButtonClass} onClick={() => void categories.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : (
        KINDS.map(({ kind, title, hint }) => {
          const items = categories.data.filter((category) => category.kind === kind)
          if (items.length === 0) return null
          return (
            <section key={kind} aria-label={title} className="flex flex-col gap-3">
              <div>
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{hint}</p>
              </div>
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {items.map((category) => (
                  <li
                    key={category.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <CategoryBadge name={category.name} color={category.color} />
                      {category.is_default && <span className="text-xs text-muted-foreground">padrão</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={ghostButtonClass}
                        aria-label={`Editar ${category.name}`}
                        onClick={() => open(category)}
                      >
                        Editar
                      </button>
                      {!category.is_default && (
                        <ConfirmButton
                          label="Excluir"
                          ariaLabel={`Excluir ${category.name}`}
                          question={`Excluir ${category.name}?`}
                          confirmLabel="Sim, excluir"
                          disabled={remove.isPending}
                          onConfirm={() => remove.mutate(category)}
                        />
                      )}
                    </span>
                    <CategoryRules
                      rules={(rules.data ?? []).filter((rule) => rule.category_id === category.id)}
                      onEdit={setEditingRule}
                      categoryName={category.name}
                      onAdd={() => setEditingRule({ categoryId: category.id })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}

      <RulesSection editing={editingRule} onEditingChange={setEditingRule} defaultOpen={toRules} />
    </div>
  )
}

/** As regras que mandam para a categoria, em português; a expressão regular só aparece ao editar. */
function CategoryRules({
  rules,
  categoryName,
  onEdit,
  onAdd,
}: {
  rules: Rule[]
  categoryName: string
  onEdit: (rule: Rule) => void
  onAdd: () => void
}) {
  return (
    <div className="flex w-full flex-col border-t border-border pt-1">
      <ul>
        {rules.map((rule) => (
          <li key={rule.id}>
            <button
              type="button"
              aria-label={`Editar regra ${rule.name}`}
              onClick={() => onEdit(rule)}
              className="flex min-h-11 w-full flex-col justify-center rounded-lg text-left text-sm hover:bg-secondary"
            >
              <span className="font-medium">
                {rule.name}
                {!rule.is_active && <span className="text-muted-foreground"> · desativada</span>}
              </span>
              <span className="line-clamp-1 break-all text-xs text-muted-foreground">{summary(rule)}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-label={`Adicionar regra em ${categoryName}`}
        onClick={onAdd}
        className="min-h-11 self-start rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        + Regra
      </button>
    </div>
  )
}

function summary(rule: Rule) {
  const conditions = Array.isArray(rule.conditions) ? rule.conditions : []
  const plain = conditions.filter((condition) => condition?.op !== 'regex').map(describeCondition)
  // Várias expressões numa regra contam uma vez só: repetir o aviso não informa nada.
  return [...(plain.length < conditions.length ? ['Padrão de texto'] : []), ...plain].join(' e ')
}
