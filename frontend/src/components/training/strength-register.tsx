import { useState } from 'react'
import { ghostButtonClass, primaryButtonClass } from '@/components/field'
import { Link } from 'react-router'
import { isPending } from '@/lib/training-store'
import type { DraftRecord, LocalExercise, LocalSet } from '@/lib/training-store'
import * as draft from '@/lib/workout-draft'
import { suggestion } from '@/lib/workout-prefill'
import { formatDay, formatWeight, parseReps, parseWeight, stepReps, stepWeight, weightText } from '@/lib/workout-values'
import type { SetValues, StartData } from '@/types/workouts'
import { DemoSuggestion } from './demo-blocks'
import { EffortNote } from './effort-note'
import { Stepper } from './stepper'
import { cardClass, confirmButtonClass, fieldClass, linkButtonClass, storageWarning } from './styles'

const describeSet = (set: SetValues) => `${set.reps} × ${formatWeight(set.weight_kg)}`

/** Os dois campos de uma série, já preenchidos, e o botão que a registra. */
function SetForm({
  initial,
  label,
  onSubmit,
  children,
}: {
  initial: SetValues | null
  label: string
  onSubmit: (values: SetValues) => void
  children?: React.ReactNode
}) {
  const [reps, setReps] = useState(initial ? String(initial.reps) : '')
  const [weight, setWeight] = useState(initial ? weightText(initial.weight_kg) : '')
  const parsedReps = parseReps(reps)
  const parsedWeight = parseWeight(weight)
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if ('value' in parsedReps && 'value' in parsedWeight) {
          onSubmit({ reps: parsedReps.value, weight_kg: parsedWeight.value })
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Stepper
          label="Repetições"
          unit="reps"
          value={reps}
          error={reps && 'error' in parsedReps ? parsedReps.error : null}
          onChange={setReps}
          onStep={(direction) => setReps(stepReps(reps, direction))}
        />
        <Stepper
          label="Carga"
          unit="kg"
          decimal
          placeholder="corpo"
          value={weight}
          error={'error' in parsedWeight ? parsedWeight.error : null}
          onChange={setWeight}
          onStep={(direction) => setWeight(stepWeight(weight, direction))}
        />
      </div>
      <button
        type="submit"
        className={confirmButtonClass}
        disabled={!('value' in parsedReps && 'value' in parsedWeight)}
      >
        {label}
      </button>
      {children}
    </form>
  )
}

function ExerciseCard({
  exercise,
  open,
  record,
  onOpen,
  onConfirm,
  onEdit,
  onRemove,
  onMore,
}: {
  exercise: LocalExercise
  open: boolean
  record: DraftRecord
  onOpen: () => void
  onConfirm: (values: SetValues) => void
  onEdit: (set: LocalSet, values: SetValues) => void
  onRemove: (set: LocalSet) => void
  onMore: () => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const done = exercise.sets
  const waiting = done.length < exercise.planned
  const number = done.length + 1
  const before = exercise.reference[done.length]
  return (
    <section className={cardClass} aria-label={exercise.name}>
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-left"
        onClick={onOpen}
      >
        <span className="font-semibold">{exercise.name}</span>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          {done.length}/{exercise.planned} séries
        </span>
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <ol className="flex flex-col gap-1">
            {done.map((set, index) => (
              <li key={set.id} className="rounded-2xl bg-muted px-3">
                <button
                  type="button"
                  aria-expanded={editing === set.id}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left text-sm"
                  onClick={() => setEditing(editing === set.id ? null : set.id)}
                >
                  <span className="w-4 tabular-nums text-muted-foreground">{index + 1}</span>
                  <span className="flex-1 font-medium tabular-nums">{describeSet(set)}</span>
                  <span className="text-xs text-muted-foreground">
                    {set.seq <= record.sentSeq ? '✓ enviada' : 'salva no aparelho'}
                  </span>
                </button>
                {editing === set.id && (
                  <div className="pb-3">
                    <SetForm
                      initial={set}
                      label="Salvar série"
                      onSubmit={(values) => {
                        setEditing(null)
                        onEdit(set, values)
                      }}
                    >
                      <button type="button" className={ghostButtonClass} onClick={() => onRemove(set)}>
                        Remover série
                      </button>
                    </SetForm>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {waiting ? (
            <div className="flex flex-col gap-2">
              <DemoSuggestion exercise={exercise.name} />
              <p className="text-sm font-medium">
                Série {number}
                {exercise.target_reps ? (
                  <span className="font-normal text-muted-foreground"> · alvo {exercise.target_reps} reps</span>
                ) : null}
              </p>
              {/* A `key` refaz os campos com a sugestão da próxima série. */}
              <SetForm
                key={done.length}
                initial={suggestion(exercise.reference, done)}
                label="Confirmar"
                onSubmit={onConfirm}
              />
              {before && <p className="text-xs text-muted-foreground">última vez: {describeSet(before)}</p>}
            </div>
          ) : (
            <button type="button" className={ghostButtonClass} onClick={onMore}>
              + série
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function StrengthRegister({
  record,
  data,
  onReplaced,
  onDone,
}: {
  record: DraftRecord
  data: StartData | null
  /** O treino foi esvaziado e passou a ter outro id. */
  onReplaced: (id: string) => void
  onDone: (message: string) => void
}) {
  const { workout } = record
  const [chosen, setChosen] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [effort, setEffort] = useState(workout.effort ? String(workout.effort) : '')
  const [note, setNote] = useState(workout.note ?? '')
  const next = workout.exercises.find((e) => e.sets.length < e.planned)
  const current = chosen ?? next?.exercise_id ?? workout.exercises.at(-1)?.exercise_id
  const others = (data?.exercises ?? []).filter((e) => !workout.exercises.some((w) => w.exercise_id === e.id))

  const apply = async (change: Promise<draft.Saved>) => {
    const saved = await change
    setWarning(saved.stored ? null : storageWarning(saved.ok))
    if (saved.ok && saved.id !== workout.id) onReplaced(saved.id)
  }

  const finish = async () => {
    const saved = await draft.save({
      ...workout,
      finished_at: new Date().toISOString(),
      effort: effort ? Number(effort) : null,
      note: note.trim() || null,
    })
    setWarning(saved.stored ? null : storageWarning(saved.ok))
    if (saved.ok) onDone(`${workout.title} concluído.`)
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-xl font-semibold">{workout.title}</h1>
        <p className="text-sm text-muted-foreground">
          {formatDay(workout.day)}
          {isPending(record) ? ' · salvo no aparelho' : record.changedSeq ? ' · enviado' : ''}
        </p>
      </div>
      {warning && (
        <p role="alert" className="text-sm text-negative">
          {warning}
        </p>
      )}
      {workout.exercises.length === 0 && (
        <div className={`${cardClass} flex flex-col gap-2`}>
          <p>Este treino ainda não tem exercícios.</p>
          <Link to="/treinos/fichas" className={linkButtonClass}>
            {others.length > 0 ? 'Editar as fichas' : 'Cadastrar exercícios numa ficha'}
          </Link>
        </div>
      )}
      {workout.exercises.map((exercise) => (
        <ExerciseCard
          key={`${workout.id}-${exercise.exercise_id}`}
          exercise={exercise}
          record={record}
          open={exercise.exercise_id === current}
          onOpen={() => setChosen(exercise.exercise_id)}
          onConfirm={(values) => {
            // Na última série prevista, a tela segue para o próximo exercício.
            setChosen(exercise.sets.length + 1 < exercise.planned ? exercise.exercise_id : null)
            void apply(draft.confirmSet(workout, exercise.exercise_id, values))
          }}
          onEdit={(set, values) => void apply(draft.editSet(workout, exercise.exercise_id, set.id, values))}
          onRemove={(set) => void apply(draft.removeSet(workout, exercise.exercise_id, set.id))}
          onMore={() => {
            setChosen(exercise.exercise_id)
            draft.updateLocal({
              ...workout,
              exercises: workout.exercises.map((e) => (e === exercise ? { ...e, planned: e.planned + 1 } : e)),
            })
          }}
        />
      ))}
      {others.length > 0 && (
        <select
          aria-label="+ exercício"
          className={fieldClass}
          value=""
          onChange={(event) => {
            const exercise = others.find((e) => e.id === event.target.value)
            if (!exercise) return
            setChosen(exercise.id)
            draft.addExercise(workout, exercise, data)
          }}
        >
          <option value="">+ exercício</option>
          {others.map((exercise) => (
            <option key={exercise.id} value={exercise.id}>
              {exercise.name}
            </option>
          ))}
        </select>
      )}
      {!draft.hasSets(workout) ? null : finishing ? (
        <div className={`${cardClass} flex flex-col gap-3`}>
          <EffortNote effort={effort} note={note} onEffort={setEffort} onNote={setNote} />
          <button type="button" className={primaryButtonClass} onClick={() => void finish()}>
            Concluir treino
          </button>
          <button type="button" className={linkButtonClass} onClick={() => setFinishing(false)}>
            Continuar registrando
          </button>
        </div>
      ) : (
        <button type="button" className={ghostButtonClass} onClick={() => setFinishing(true)}>
          Concluir
        </button>
      )}
    </div>
  )
}
