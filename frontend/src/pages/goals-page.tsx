import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ghostButtonClass, primaryButtonClass, StateMessage } from '@/components/field'
import { GoalCard } from '@/components/goals/goal-card'
import { GoalForm } from '@/components/goals/goal-form'
import { PlanImportPanel } from '@/components/goals/plan-import'
import { MonthPicker } from '@/components/month-picker'
import { useCategories } from '@/hooks/use-reference-data'
import { createGoal, endGoal, fetchGoals, updateGoal } from '@/lib/api-client'
import { monthRange } from '@/lib/month-range'
import { queryKeys } from '@/lib/query-keys'
import type { GoalInput } from '@/types/api'

export function GoalsPage() {
  // O mês fica no endereço (?mes=2026-11), como na visão geral.
  const [params, setParams] = useSearchParams()
  const monthParam = params.get('mes')
  const month = monthParam && monthRange(monthParam) ? monthParam : null
  const [open, setOpen] = useState<'create' | 'import' | null>(null)
  const close = () => setOpen(null)
  const client = useQueryClient()
  const goals = useQuery({ queryKey: queryKeys.goals(month), queryFn: () => fetchGoals(month) })
  const categories = useCategories()

  const change = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.goalsAll }),
  })
  const run = (action: () => Promise<unknown>) => change.mutateAsync(action)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Metas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Limites de gasto (pela data da compra, já descontados os reembolsos) e quanto investir por mês (aplicações
            menos resgates).
          </p>
        </div>
        <MonthPicker
          label="Mês das metas"
          value={month ?? goals.data?.month ?? ''}
          onChange={(next) => setParams({ mes: next }, { replace: true })}
        />
      </header>

      {open === 'import' ? (
        <PlanImportPanel categories={categories.data ?? []} onClose={close} />
      ) : open === 'create' ? (
        <section className="rounded-[28px] border border-border bg-card p-5">
          <GoalForm
            title="Nova meta"
            categories={categories.data ?? []}
            busy={change.isPending}
            onSubmit={(data: GoalInput) =>
              void run(() => createGoal(data)).then(close, () => {})
            }
            onCancel={close}
          />
        </section>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryButtonClass} onClick={() => setOpen('create')}>
            Nova meta
          </button>
          <button type="button" className={ghostButtonClass} onClick={() => setOpen('import')}>
            Importar plano anual
          </button>
        </div>
      )}

      {change.isError && <StateMessage tone="error">{change.error.message}</StateMessage>}
      {categories.isError && <StateMessage tone="error">{categories.error.message}</StateMessage>}

      {goals.isPending ? (
        <StateMessage>Carregando metas…</StateMessage>
      ) : goals.isError ? (
        <StateMessage tone="error">
          {goals.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void goals.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : goals.data.goals.length === 0 ? (
        <StateMessage>Nenhuma meta ainda. Crie um limite de gasto ou uma meta de aporte em “Nova meta”.</StateMessage>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {goals.data.goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              busy={change.isPending}
              onSave={(data) => run(() => updateGoal(goal.id, data))}
              onEnd={() => void run(() => endGoal(goal.id)).catch(() => {})}
            />
          ))}
        </div>
      )}
    </div>
  )
}
