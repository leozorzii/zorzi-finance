import { useId, useState } from 'react'
import { CategoryBadge } from '@/components/category-chip'
import { ConfirmButton } from '@/components/confirm-button'
import { ghostButtonClass } from '@/components/field'
import { cn } from '@/lib/utils'
import { toNumber } from '@/lib/format'
import type { Goal, GoalInput, GoalProgress } from '@/types/api'
import { GoalForm } from './goal-form'
import { goalName, money, nextVersion, outcome, periodLabel, remainingText, startLabel, STATUS } from './labels'
import { ItemActions } from '@/components/item-actions'

export function GoalCard({
  goal,
  busy,
  onSave,
  onEnd,
}: {
  goal: Goal
  busy: boolean
  onSave: (data: GoalInput) => Promise<unknown>
  onEnd: () => void
}) {
  const titleId = useId()
  const [editing, setEditing] = useState(false)
  const name = goalName(goal)
  const { current } = goal
  const planned = nextVersion(goal.versions, goal.this_period)

  return (
    <article aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3 rounded-[28px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="m-0 text-[17px] font-semibold tracking-[-0.02em]">
          {goal.category ? <CategoryBadge name={name} color={goal.category.color} /> : name}
        </h2>
        <span className="text-xs text-muted-foreground">{goal.period === 'week' ? 'Por semana' : 'Por mês'}</span>
      </div>

      {current ? (
        <Progress goal={goal} progress={current} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {goal.ended ? 'Meta encerrada.' : 'Esta meta não vale neste período.'}
        </p>
      )}

      {goal.history.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">Histórico</summary>
          <ul className="divide-y divide-border">
            {goal.history.map((progress) => (
              <HistoryRow key={progress.start} goal={goal} progress={progress} />
            ))}
          </ul>
        </details>
      )}

      {editing ? (
        <GoalForm
          title={`Editar ${name}`}
          initialAmount={current?.target.replace('.', ',')}
          goal={goal}
          busy={busy}
          onSubmit={(data) =>
            // Só fecha se salvou; o erro aparece no alto da página e o que foi digitado fica.
            void onSave(data).then(
              () => setEditing(false),
              () => {},
            )
          }
          onCancel={() => setEditing(false)}
        />
      ) : (
        // Num período terminado não há botões: a mudança valeria a partir de hoje, e não dele.
        !goal.ended &&
        !current?.closed && (
          <div className="mt-auto flex flex-wrap gap-2">
            <ItemActions item={name}>
              <button
                type="button"
                aria-label={`Editar ${name}`}
                className={ghostButtonClass}
                onClick={() => setEditing(true)}
              >
                Editar
              </button>
              <ConfirmButton
                label="Encerrar"
                ariaLabel={`Encerrar ${name}`}
                question={
                  planned
                    ? `Encerrar a partir do período atual? As mudanças planejadas desde ${startLabel(goal.period, planned.starts_on)} também serão apagadas.`
                    : 'Encerrar a partir do período atual?'
                }
                confirmLabel="Sim, encerrar"
                disabled={busy}
                onConfirm={onEnd}
              />
            </ItemActions>
          </div>
        )
      )}
    </article>
  )
}

function Progress({ goal, progress }: { goal: Goal; progress: GoalProgress }) {
  const status = STATUS[progress.status]
  const result = progress.closed ? outcome(progress.status) : status
  const Icon = result.icon
  // Só o desenho: a barra para nas pontas, o texto mostra o percentual de verdade.
  const width = Math.min(100, Math.max(0, toNumber(progress.percent)))
  const percent = `${progress.percent.replace('.', ',').replace(/,0$/, '')}%`
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground first-letter:uppercase">
        {periodLabel(goal, progress)}
        {!progress.closed && ' · em andamento'}
      </p>
      <p className="tabular-nums">
        <span className="text-2xl font-semibold tracking-[-0.03em]">{money(progress.actual)}</span>{' '}
        <span className="text-sm text-muted-foreground">de {money(progress.target)}</span>
      </p>
      <div
        role="progressbar"
        aria-label={`Progresso de ${goalName(goal)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`${percent}, ${result.label}`}
        className="h-2.5 overflow-hidden rounded-full bg-secondary"
      >
        <div className={cn('h-full rounded-full', status.bar)} style={{ width: `${width}%` }} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <span className={cn('inline-flex items-center gap-1.5 font-medium', result.text)}>
          <Icon aria-hidden className="size-4" />
          {result.label} · {percent}
        </span>
        <span className="tabular-nums text-muted-foreground">{remainingText(goal, progress)}</span>
      </div>
    </div>
  )
}

function HistoryRow({ goal, progress }: { goal: Goal; progress: GoalProgress }) {
  const result = outcome(progress.status)
  const Icon = result.icon
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm">
      <span className="first-letter:uppercase">{periodLabel(goal, progress)}</span>
      <span className="tabular-nums text-muted-foreground">
        {money(progress.actual)} de {money(progress.target)}
      </span>
      <span className={cn('inline-flex items-center gap-1 font-medium', result.text)}>
        <Icon aria-hidden className="size-4" />
        {result.label}
      </span>
    </li>
  )
}
