import { useState } from 'react'
import { controlClass, Field, primaryButtonClass } from '@/components/field'
import type { LocalWorkout } from '@/lib/training-store'
import * as draft from '@/lib/workout-draft'
import { formatDay } from '@/lib/workout-values'
import type { StartData, Template } from '@/types/workouts'
import { EffortNote } from './effort-note'
import { cardClass } from './styles'

const SHORTCUTS = [30, 45, 60, 90]

/** Registrar atividade numa tela só. Com `existing`, corrige um envio que o servidor recusou. */
export function ActivityForm({
  template,
  day,
  data,
  existing,
  onDone,
}: {
  template: Template | null
  day: string
  data: StartData | null
  existing?: LocalWorkout
  onDone: (message: string) => void
}) {
  const standalone = !existing && !template
  const last = data?.last_durations.find((d) => d.template_id === (template?.id ?? null))
  const [name, setName] = useState(existing?.title ?? template?.name ?? '')
  const [minutes, setMinutes] = useState(
    String(existing?.duration_minutes ?? (template ? (last?.duration_minutes ?? '') : '')),
  )
  const [effort, setEffort] = useState(existing?.effort ? String(existing.effort) : '')
  const [note, setNote] = useState(existing?.note ?? '')
  const [failed, setFailed] = useState(false)
  const duration = Number(minutes)
  const validDuration = /^\d{1,3}$/.test(minutes) && duration >= 1 && duration <= 600
  const title = name.trim().replace(/\s+/g, ' ')

  const submit = async () => {
    const fields = { duration_minutes: duration, effort: effort ? Number(effort) : null, note: note.trim() || null }
    const workout = existing ? { ...existing, ...fields } : draft.activityDraft(template, title, day, fields)
    const saved = await draft.save(workout)
    setFailed(!saved.ok)
    if (saved.ok) onDone(`${workout.title} registrado.`)
  }

  return (
    <form
      className={`${cardClass} flex flex-col gap-4`}
      onSubmit={(event) => {
        event.preventDefault()
        if (validDuration && title) void submit()
      }}
    >
      <div>
        <h1 className="text-xl font-semibold">{standalone ? 'Atividade avulsa' : name}</h1>
        <p className="text-sm text-muted-foreground">{formatDay(existing?.day ?? day)}</p>
      </div>
      {standalone && (
        <Field label="Nome da atividade" htmlFor="activity-name">
          <input
            id="activity-name"
            className={controlClass}
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      )}
      <Field label="Duração (min)" htmlFor="duration">
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Atalhos de duração">
          {SHORTCUTS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={minutes === String(value)}
              className="min-h-11 cursor-pointer rounded-full border border-border text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => setMinutes(String(value))}
            >
              {value}
            </button>
          ))}
        </div>
        <input
          id="duration"
          className={controlClass}
          inputMode="numeric"
          autoComplete="off"
          value={minutes}
          aria-invalid={minutes !== '' && !validDuration}
          onChange={(event) => setMinutes(event.target.value)}
        />
        {minutes !== '' && !validDuration && (
          <p role="alert" className="text-xs text-negative">
            Duração: de 1 a 600 minutos.
          </p>
        )}
      </Field>
      <EffortNote effort={effort} note={note} onEffort={setEffort} onNote={setNote} />
      {failed && (
        <p role="alert" className="text-sm text-negative">
          Não deu para salvar no aparelho, e o servidor não confirmou. Tente de novo.
        </p>
      )}
      <button type="submit" className={`${primaryButtonClass} min-h-12 text-base`} disabled={!validDuration || !title}>
        Salvar
      </button>
    </form>
  )
}
