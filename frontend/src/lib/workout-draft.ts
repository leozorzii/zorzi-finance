/** Mudanças num treino em registro. As funções de gravação devolvem o que a tela precisa saber. */
import type { Exercise, SetValues, StartData, Template } from '@/types/workouts'
import * as queue from './training-queue'
import * as store from './training-store'
import type { DraftRecord, LocalExercise, LocalWorkout } from './training-store'
import { lastTime } from './workout-prefill'
import { todayInSaoPaulo } from './workout-values'

export interface Saved {
  /** O id muda quando o treino foi esvaziado: o que vier depois é outro treino. */
  id: string
  /** `false`: o aparelho não gravou e o servidor não confirmou. */
  ok: boolean
  /** `false`: o aparelho não gravou, mesmo que o servidor tenha confirmado. */
  stored: boolean
}

export function exerciseFor(
  exercise: { exercise_id: string; name: string },
  workoutId: string,
  data: StartData | null,
  planned?: number,
  targetReps: number | null = null,
): LocalExercise {
  const drafts = store.listDrafts().map((record) => ({ ...record.workout, removed: record.removed }))
  const reference = lastTime(exercise.exercise_id, data, drafts, workoutId)
  return {
    exercise_id: exercise.exercise_id,
    name: exercise.name,
    planned: planned ?? Math.max(reference.length, 1),
    target_reps: targetReps,
    reference,
    sets: [],
  }
}

function blank(day: string, over: Pick<LocalWorkout, 'template_id' | 'kind' | 'title'>): LocalWorkout {
  return {
    id: crypto.randomUUID(),
    day,
    // Registro de outro dia não tem hora de início.
    started_at: day === todayInSaoPaulo() ? new Date().toISOString() : null,
    finished_at: null,
    duration_minutes: null,
    effort: null,
    note: null,
    exercises: [],
    ...over,
  }
}

/** Começa um treino de musculação (ou reabre o que já está em andamento para a ficha no dia). */
export function startStrength(template: Template | null, day: string, data: StartData | null): string {
  const title = template?.name ?? 'Treino livre'
  const open = store
    .listDrafts()
    .find(
      ({ workout, removed }) =>
        !removed &&
        workout.kind === 'strength' &&
        workout.day === day &&
        workout.finished_at === null &&
        workout.template_id === (template?.id ?? null) &&
        workout.title === title,
    )
  // Com série (ou algo a enviar), continua como está. Vazio, é remontado: a ficha pode ter mudado.
  if (open && (hasSets(open.workout) || open.changedSeq > 0)) return open.workout.id

  const workout = blank(day, { template_id: template?.id ?? null, kind: 'strength', title })
  if (open) workout.id = open.workout.id
  // Arquivado continua na ficha, mas não é oferecido para registrar.
  workout.exercises = (template?.exercises ?? [])
    .filter((e) => !e.archived)
    .map((e) => exerciseFor(e, workout.id, data, e.sets, e.target_reps))
  const record = store.newRecord(workout)
  if (!store.saveDraft(record)) store.keepInMemory(record)
  return workout.id
}

export function activityDraft(
  template: Template | null,
  title: string,
  day: string,
  fields: Pick<LocalWorkout, 'duration_minutes' | 'effort' | 'note'>,
): LocalWorkout {
  const workout = blank(day, { template_id: template?.id ?? null, kind: 'activity', title })
  return { ...workout, ...fields, started_at: null, finished_at: new Date().toISOString() }
}

/** Grava a nova forma do treino: primeiro no aparelho, depois o envio roda sozinho. */
export async function save(workout: LocalWorkout, stamp = store.nextStamp().seq): Promise<Saved> {
  const record: DraftRecord = store.readDraft(workout.id) ?? store.newRecord(workout)
  const result = await queue.commit({
    ...record,
    workout,
    removed: false,
    changedSeq: stamp,
    // Uma correção volta a tentar o que o servidor recusou; conflito e exclusão pedem escolha.
    block: record.block?.kind === 'rejected' ? null : record.block,
  })
  return { id: workout.id, ok: result.stored || result.sent, stored: result.stored }
}

function withExercise(workout: LocalWorkout, exerciseId: string, change: (e: LocalExercise) => LocalExercise) {
  return {
    ...workout,
    exercises: workout.exercises.map((e) => (e.exercise_id === exerciseId ? change(e) : e)),
  }
}

export function confirmSet(workout: LocalWorkout, exerciseId: string, values: SetValues): Promise<Saved> {
  const { seq } = store.nextStamp()
  const set = { id: crypto.randomUUID(), seq, ...values }
  return save(
    withExercise(workout, exerciseId, (e) => ({ ...e, sets: [...e.sets, set] })),
    seq,
  )
}

export function editSet(
  workout: LocalWorkout,
  exerciseId: string,
  setId: string,
  values: SetValues,
): Promise<Saved> {
  const { seq } = store.nextStamp()
  return save(
    withExercise(workout, exerciseId, (e) => ({
      ...e,
      sets: e.sets.map((set) => (set.id === setId ? { ...set, ...values, seq } : set)),
    })),
    seq,
  )
}

export async function removeSet(workout: LocalWorkout, exerciseId: string, setId: string): Promise<Saved> {
  const next = withExercise(workout, exerciseId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }))
  if (next.exercises.some((e) => e.sets.length)) return save(next)
  // Treino sem série nenhuma é excluído; o que vier depois é um treino com id novo.
  await queue.remove(workout.id)
  const fresh = queue.withNewIds(next)
  const record = store.newRecord(fresh)
  if (!store.saveDraft(record)) store.keepInMemory(record)
  return { id: fresh.id, ok: true, stored: true }
}

/** Muda o que não é enviado sozinho (linhas de série, exercício acrescentado sem série). */
export function updateLocal(workout: LocalWorkout): void {
  const record = store.readDraft(workout.id)
  if (!record) return
  const updated = { ...record, workout, updatedAt: Date.now() }
  if (!store.saveDraft(updated)) store.keepInMemory(updated)
}

export const addExercise = (workout: LocalWorkout, exercise: Exercise, data: StartData | null) =>
  updateLocal({
    ...workout,
    exercises: [
      ...workout.exercises,
      exerciseFor({ exercise_id: exercise.id, name: exercise.name }, workout.id, data),
    ],
  })

export const hasSets = (workout: LocalWorkout) => workout.exercises.some((e) => e.sets.length > 0)
