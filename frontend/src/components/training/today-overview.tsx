import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { ghostButtonClass, primaryButtonClass } from '@/components/field'
import { queryKeys } from '@/lib/query-keys'
import * as queue from '@/lib/training-queue'
import { isPending } from '@/lib/training-store'
import type { DraftRecord } from '@/lib/training-store'
import { cn } from '@/lib/utils'
import * as draft from '@/lib/workout-draft'
import { weekRings } from '@/lib/workout-rings'
import { formatDay, weekdayOf } from '@/lib/workout-values'
import { listWorkoutsOfDay } from '@/lib/workouts-api'
import type { StartData, Template } from '@/types/workouts'
import { RingsCard } from './rings-card'
import { cardClass, fieldClass, linkButtonClass } from './styles'

/** O que já foi registrado no dia: o do servidor (cópia local) e o que ainda está no aparelho. */
function registered(data: StartData, drafts: DraftRecord[], day: string) {
  const onDevice = new Set(drafts.map((d) => d.workout.id))
  const local = drafts
    .filter((d) => !d.removed && d.workout.day === day && d.changedSeq > 0)
    .map((d) => ({
      id: d.workout.id,
      title: d.workout.title,
      detail: describe(d.workout.duration_minutes, d.workout.exercises.reduce((n, e) => n + e.sets.length, 0)),
      state: isPending(d) ? 'salvo no aparelho' : 'enviado',
    }))
  const server = data.week
    .filter((w) => w.day === day && !onDevice.has(w.id))
    .map((w) => ({ id: w.id, title: w.title, detail: describe(w.duration_minutes, w.sets.length), state: 'enviado' }))
  return [...local, ...server]
}

const describe = (minutes: number | null, sets: number) =>
  sets ? `${sets} ${sets === 1 ? 'série' : 'séries'}` : `${minutes} min`

/** Já há registro terminado desta ficha no dia (no aparelho ou no servidor)? */
function isDone(data: StartData, drafts: DraftRecord[], day: string, templateId: string) {
  const onDevice = new Set(drafts.map((d) => d.workout.id))
  const finished = (w: { template_id: string | null; day: string; kind: string; finished_at: string | null }) =>
    w.template_id === templateId && w.day === day && (w.kind === 'activity' || w.finished_at !== null)
  return (
    drafts.some((d) => !d.removed && d.changedSeq > 0 && finished(d.workout)) ||
    data.week.some((w) => !onDevice.has(w.id) && finished(w))
  )
}

export function TodayOverview({
  data,
  drafts,
  today,
  day,
  onDay,
  onOpen,
  onActivity,
}: {
  data: StartData
  drafts: DraftRecord[]
  today: string
  day: string
  onDay: (day: string) => void
  onOpen: (id: string) => void
  /** `null`: atividade avulsa. */
  onActivity: (template: Template | null) => void
}) {
  const [pickingDay, setPickingDay] = useState(false)
  const [anyway, setAnyway] = useState(false)
  const [others, setOthers] = useState(false)
  const { templates, schedule } = data
  const hasSchedule = schedule.some((s) => s.template_id)
  const planned = templates.find((t) => t.id === schedule.find((s) => s.weekday === weekdayOf(day))?.template_id)
  const open = drafts.filter(
    (d) => !d.removed && d.workout.kind === 'strength' && !d.workout.finished_at && draft.hasSets(d.workout),
  )
  // A cópia do aparelho só tem a semana atual: um dia de semanas passadas é conferido no servidor.
  const past = day < data.week_start
  const ofDay = useQuery({
    // Dentro da chave do histórico: corrigir, excluir e o envio da fila invalidam junto.
    queryKey: [...queryKeys.trainingHistory, 'day', day],
    queryFn: () => listWorkoutsOfDay(day),
    enabled: past,
    networkMode: 'always',
  })
  const known = past ? { ...data, week: ofDay.data?.workouts ?? [] } : data
  const unchecked = past && !ofDay.data
  const done = registered(known, drafts, day)
  const rest = hasSchedule && !planned
  // Com o previsto já feito, ele deixa de ser a ação principal da tela.
  const plannedDone = planned !== undefined && isDone(known, drafts, day, planned.id)

  const begin = (template: Template | null) => {
    if (template?.kind === 'activity') onActivity(template)
    else onOpen(draft.startStrength(template, day, data))
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-xl font-semibold">Treinos</h1>
        {pickingDay ? (
          <input
            type="date"
            aria-label="Dia do registro"
            className={fieldClass}
            min="2000-01-01"
            max={today}
            value={day}
            onChange={(event) => {
              const value = event.target.value
              if (value && value >= '2000-01-01' && value <= today) onDay(value)
            }}
          />
        ) : (
          <button type="button" className={linkButtonClass} onClick={() => setPickingDay(true)}>
            {day === today ? 'Hoje' : formatDay(day)} · mudar dia
          </button>
        )}
      </div>

      {templates.length > 0 && <RingsCard rings={weekRings(data, drafts, today)} />}

      {open.map(({ workout }) => (
        <section key={workout.id} className={`${cardClass} flex flex-col gap-2`} aria-label={`Em andamento: ${workout.title}`}>
          <p className="text-sm font-medium">
            {workout.day === today
              ? `${workout.title} em andamento`
              : `${workout.title} de ${formatDay(workout.day)} ainda aberto`}
          </p>
          <button type="button" className={primaryButtonClass} onClick={() => onOpen(workout.id)}>
            Continuar
          </button>
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() =>
              void draft.save({ ...workout, finished_at: new Date().toISOString() }).then(() => queue.prune())
            }
          >
            Concluir
          </button>
        </section>
      ))}

      {templates.length === 0 ? (
        <div className={`${cardClass} flex flex-col gap-3`}>
          <p>Crie sua primeira ficha ou registre uma atividade.</p>
          <Link to="/treinos/fichas" className={primaryButtonClass}>
            Criar ficha
          </Link>
          <button type="button" className={ghostButtonClass} onClick={() => onActivity(null)}>
            Registrar atividade
          </button>
          <button type="button" className={ghostButtonClass} onClick={() => begin(null)}>
            Treino livre
          </button>
        </div>
      ) : (
        <>
          {!hasSchedule && (
            <Link to="/treinos/semana" className={`${linkButtonClass} self-start`}>
              Montar a semana
            </Link>
          )}
          {planned && !plannedDone && !open.some((d) => d.workout.template_id === planned.id && d.workout.day === day) && (
            <button
              type="button"
              // Sem saber se o dia já tem registro, não é o destaque.
              className={cn(unchecked ? ghostButtonClass : primaryButtonClass, 'min-h-14 text-base')}
              onClick={() => begin(planned)}
            >
              {planned.kind === 'activity' ? `Registrar ${planned.name}` : `Começar ${planned.name}`}
            </button>
          )}
          {planned && unchecked && ofDay.isError && (
            <p className="text-sm text-muted-foreground">
              Sem o servidor, não dá para saber se este dia já foi registrado.
            </p>
          )}
          {rest && (
            <div className={`${cardClass} flex flex-col gap-3`}>
              <p>Descanso {day === today ? 'hoje' : 'neste dia'}.</p>
              {!anyway && (
                <button type="button" className={primaryButtonClass} onClick={() => setAnyway(true)}>
                  Treinar mesmo assim
                </button>
              )}
            </div>
          )}
          {planned && (
            <button
              type="button"
              className={plannedDone && open.length === 0 ? primaryButtonClass : ghostButtonClass}
              aria-expanded={others}
              aria-controls="other-workout-list"
              onClick={() => setOthers((value) => !value)}
            >
              Outro treino
            </button>
          )}
          {(planned ? others : !rest || anyway) && (
            <section
              id="other-workout-list"
              className="flex flex-col gap-2"
              aria-label={planned ? 'Outros treinos' : undefined}
              aria-labelledby={planned ? undefined : 'other-workout'}
            >
              {!planned && (
                <h2 id="other-workout" className="text-sm font-medium text-muted-foreground">
                  Escolha o treino
                </h2>
              )}
              {templates
                .filter((t) => plannedDone || t.id !== planned?.id)
                .map((template) => (
                  <button key={template.id} type="button" className={ghostButtonClass} onClick={() => begin(template)}>
                    {template.name}
                  </button>
                ))}
              <button type="button" className={ghostButtonClass} onClick={() => begin(null)}>
                Treino livre
              </button>
              <button type="button" className={ghostButtonClass} onClick={() => onActivity(null)}>
                Atividade avulsa
              </button>
            </section>
          )}
        </>
      )}

      {done.length > 0 && (
        <section aria-labelledby="done" className={cardClass}>
          <h2 id="done" className="text-sm font-medium text-muted-foreground">
            Registrado {day === today ? 'hoje' : 'neste dia'}
          </h2>
          <ul>
            {done.map((item) => (
              <li key={item.id} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                <span>
                  <span className="font-medium">{item.title}</span> · {item.detail}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{item.state}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
