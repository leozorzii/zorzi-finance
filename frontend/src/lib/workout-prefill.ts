/** "Repetir o último": a última vez de cada exercício e a sugestão de cada série (spec 0101). */
import type { SetValues, StartData } from '@/types/workouts'
import type { LocalWorkout } from './training-store'

interface Candidate {
  day: string
  /** No mesmo dia, o que está no aparelho é o mais novo. */
  local: number
  moment: string
  sets: SetValues[]
}

const values = ({ reps, weight_kg }: SetValues): SetValues => ({ reps, weight_kg })

/**
 * As séries do treino mais recente (por dia e depois por início) que tem o exercício, fora o
 * treino em registro. `drafts` são os treinos do aparelho; os marcados com `removed` escondem a
 * cópia que o servidor mandou.
 */
export function lastTime(
  exerciseId: string,
  data: StartData | null,
  drafts: (LocalWorkout & { removed?: boolean })[],
  currentId: string,
): SetValues[] {
  const candidates: Candidate[] = []
  const onDevice = new Set(drafts.map((draft) => draft.id))
  for (const draft of drafts) {
    if (draft.removed || draft.id === currentId) continue
    const sets = draft.exercises.find((e) => e.exercise_id === exerciseId)?.sets
    if (sets?.length) candidates.push({ day: draft.day, local: 1, moment: draft.started_at ?? '', sets })
  }
  const recent = data?.recent.find((r) => r.exercise_id === exerciseId)?.workouts ?? []
  // A API já manda o mais novo primeiro.
  const known = recent.find((w) => w.workout_id !== currentId && !onDevice.has(w.workout_id))
  if (known) candidates.push({ day: known.day, local: 0, moment: '', sets: known.sets })

  candidates.sort(
    (a, b) => b.day.localeCompare(a.day) || b.local - a.local || b.moment.localeCompare(a.moment),
  )
  return candidates[0]?.sets.map(values) ?? []
}

/** Os valores que já vêm no próximo campo; `null` quando não há de onde tirar. */
export function suggestion(reference: SetValues[], done: SetValues[]): SetValues | null {
  const next = reference[done.length] ?? done.at(-1)
  return next ? values(next) : null
}
