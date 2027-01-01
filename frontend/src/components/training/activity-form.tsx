import { useState } from 'react'
import { Field } from '@/components/field'
import type { LocalWorkout } from '@/lib/training-store'
import * as draft from '@/lib/workout-draft'
import { formatDay } from '@/lib/workout-values'
import type { StartData, Template } from '@/types/workouts'
import { EffortNote } from './effort-note'
import { cardClass, confirmButtonClass, fieldClass, storageWarning } from './styles'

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
  // A avulsa tem nome digitado, que também pode ser o motivo da recusa.
  const standalone = existing ? existing.template_id === null : !template
  const last = data?.last_durations.find((d) => d.template_id === (template?.id ?? null))
  const [name, setName] = useState(existing?.title ?? template?.name ?? '')
  const [minutes, setMinutes] = useState(
    String(existing?.duration_minutes ?? (template ? (last?.duration_minutes ?? '') : '')),
  )
  const [effort, setEffort] = useState(existing?.effort ? String(existing.effort) : '')
  const [note, setNote] = useState(existing?.note ?? '')
  const [warning, setWarning] = useState<string | null>(null)
  const duration = Number(minutes)
  const validDuration = /^\d{1,3}$/.test(minutes) && duration >= 1 && duration <= 600
  const title = name.trim().replace(/\s+/g, ' ')

  const submit = async () => {
    const fields = { duration_minutes: duration, effort: effort ? Number(effort) : null, note: note.trim() || null }
    const workout = existing ? { ...existing, ...fields, title } : draft.activityDraft(template, title, day, fields)
    const saved = await draft.save(workout)
    setWarning(saved.ok ? null : storageWarning(false))
    if (saved.ok) onDone(`${workout.title} registrado.${saved.stored ? '' : ` ${storageWarning(true)}`}`)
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
        <h1 className="text-xl font-semibold">{standalone ? 'Atividade avulsa' : title}</h1>
        <p className="text-sm text-muted-foreground">{formatDay(existing?.day ?? day)}</p>
      </div>
      {standalone && (
        <Field label="Nome da atividade" htmlFor="activity-name">
          <input
            id="activity-name"
            className={fieldClass}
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
          className={fieldClass}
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
      {warning && (
        <p role="alert" className="text-sm text-negative">
          {warning}
        </p>
      )}
      <button type="submit" className={confirmButtonClass} disabled={!validDuration || !title}>
        Salvar
      </button>
    </form>
  )
}
