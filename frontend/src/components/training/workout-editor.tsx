import { useState } from 'react'
import { Field, ghostButtonClass } from '@/components/field'
import { fromServer, payload } from '@/lib/training-queue'
import { newRecord, nextStamp } from '@/lib/training-store'
import type { LocalWorkout } from '@/lib/training-store'
import { parseReps, parseWeight, stepReps, stepWeight, todayInSaoPaulo, weightText } from '@/lib/workout-values'
import { putWorkout } from '@/lib/workouts-api'
import { ApiError } from '@/lib/api'
import type { WorkoutRead } from '@/types/workouts'
import { EffortNote } from './effort-note'
import { Stepper } from './stepper'
import { cardClass, confirmButtonClass, fieldClass, linkButtonClass } from './styles'

interface Row {
  id: string
  reps: string
  weight: string
}

/** Corrigir um treino antigo. Exige o servidor: nada fica guardado no aparelho. */
export function WorkoutEditor({
  workout,
  onSaved,
  onCancel,
}: {
  workout: WorkoutRead
  onSaved: () => void
  onCancel: () => void
}) {
  const [base] = useState(() => fromServer(workout, { exercises: [] } as unknown as LocalWorkout))
  const [rows, setRows] = useState<Row[][]>(() =>
    base.exercises.map((e) =>
      e.sets.map((s) => ({ id: s.id, reps: String(s.reps), weight: weightText(s.weight_kg) })),
    ),
  )
  const [day, setDay] = useState(workout.day)
  const [title, setTitle] = useState(workout.title)
  const [minutes, setMinutes] = useState(String(workout.duration_minutes ?? ''))
  const [effort, setEffort] = useState(workout.effort ? String(workout.effort) : '')
  const [note, setNote] = useState(workout.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const activity = workout.kind === 'activity'
  const today = todayInSaoPaulo()

  const sets = rows.map((list) =>
    list.map((row) => {
      const reps = parseReps(row.reps)
      const weight = parseWeight(row.weight)
      return 'value' in reps && 'value' in weight ? { reps: reps.value, weight_kg: weight.value } : null
    }),
  )
  const duration = Number(minutes)
  const validDuration = /^\d{1,3}$/.test(minutes) && duration >= 1 && duration <= 600
  const count = rows.reduce((total, list) => total + list.length, 0)
  const valid =
    day >= '2000-01-01' &&
    day <= today &&
    title.trim() !== '' &&
    (activity ? validDuration : count > 0 && sets.every((list) => list.every(Boolean)))

  const change = (exercise: number, list: Row[]) => setRows(rows.map((old, i) => (i === exercise ? list : old)))

  const save = async () => {
    setSaving(true)
    setError(null)
    const edited: LocalWorkout = {
      ...base,
      day,
      // Noutro dia, a hora antiga atrapalharia a ordem (e a "última vez").
      started_at: day === workout.day ? base.started_at : null,
      title: title.trim(),
      duration_minutes: activity ? duration : workout.duration_minutes,
      effort: effort ? Number(effort) : null,
      note: note.trim() || null,
      exercises: base.exercises.map((exercise, i) => ({
        ...exercise,
        sets: rows[i].map((row, j) => ({ id: row.id, seq: 0, ...sets[i][j]! })),
      })),
    }
    try {
      const { seq } = nextStamp()
      await putWorkout(workout.id, payload({ ...newRecord(edited), changedSeq: seq, baseVersion: workout.version }))
      onSaved()
    } catch (failure) {
      const status = failure instanceof ApiError ? failure.status : 0
      setError(
        status === 409
          ? 'Este treino mudou em outro aparelho. Volte e abra de novo.'
          : status === 410
            ? 'Este treino foi excluído.'
            : failure instanceof ApiError
              ? failure.message
              : 'Não foi possível falar com o servidor.',
      )
      setSaving(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) void save()
      }}
    >
      <h1 className="text-xl font-semibold">Corrigir {workout.title}</h1>
      <Field label="Dia" htmlFor="edit-day">
        <input
          id="edit-day"
          type="date"
          className={fieldClass}
          min="2000-01-01"
          max={today}
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </Field>
      {activity && (
        <>
          {workout.template_id === null && (
            <Field label="Nome da atividade" htmlFor="edit-title">
              <input
                id="edit-title"
                className={fieldClass}
                maxLength={60}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
          )}
          <Field label="Duração (min)" htmlFor="edit-duration">
            <input
              id="edit-duration"
              className={fieldClass}
              inputMode="numeric"
              value={minutes}
              aria-invalid={!validDuration}
              onChange={(event) => setMinutes(event.target.value)}
            />
          </Field>
        </>
      )}
      {base.exercises.map((exercise, i) => (
        <fieldset key={exercise.exercise_id} className={`${cardClass} m-0 flex min-w-0 flex-col gap-3`}>
          <legend className="sr-only">{exercise.name}</legend>
          <p aria-hidden className="font-semibold">
            {exercise.name}
          </p>
          {rows[i].map((row, j) => {
            const set = (over: Partial<Row>) => change(i, rows[i].map((r) => (r.id === row.id ? { ...r, ...over } : r)))
            const reps = parseReps(row.reps)
            const weight = parseWeight(row.weight)
            return (
              <div key={row.id} role="group" aria-label={`${exercise.name}, série ${j + 1}`} className="flex flex-col gap-2 rounded-2xl bg-muted p-3">
                <p className="text-sm font-medium">Série {j + 1}</p>
                <Stepper
                  label="Repetições"
                  unit="reps"
                  value={row.reps}
                  error={'error' in reps ? reps.error : null}
                  onChange={(value) => set({ reps: value })}
                  onStep={(direction) => set({ reps: stepReps(row.reps, direction) })}
                />
                <Stepper
                  label="Carga"
                  unit="kg"
                  decimal
                  placeholder="corpo"
                  value={row.weight}
                  error={'error' in weight ? weight.error : null}
                  onChange={(value) => set({ weight: value })}
                  onStep={(direction) => set({ weight: stepWeight(row.weight, direction) })}
                />
                <button type="button" className={ghostButtonClass} onClick={() => change(i, rows[i].filter((r) => r.id !== row.id))}>
                  Remover série {j + 1}
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() => {
              const last = rows[i].at(-1) ?? { reps: '', weight: '' }
              change(i, [...rows[i], { ...last, id: crypto.randomUUID() }])
            }}
          >
            + série
          </button>
        </fieldset>
      ))}
      <div className={`${cardClass} flex flex-col gap-3`}>
        <EffortNote effort={effort} note={note} onEffort={setEffort} onNote={setNote} />
      </div>
      {!activity && count === 0 && <p className="text-sm">Sem nenhuma série, use Excluir treino.</p>}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      <button type="submit" className={confirmButtonClass} disabled={!valid || saving}>
        Salvar correção
      </button>
      <button type="button" className={linkButtonClass} onClick={onCancel}>
        Cancelar
      </button>
    </form>
  )
}
