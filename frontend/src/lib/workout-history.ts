import type { SetValues, WorkoutRead } from '@/types/workouts'
import { mondayOf } from './workout-rings'
import { formatWeight } from './workout-values'

export const describeSet = (set: SetValues) => `${set.reps} × ${formatWeight(set.weight_kg)}`

export const summary = (w: WorkoutRead) =>
  w.sets.length ? `${w.sets.length} ${w.sets.length === 1 ? 'série' : 'séries'}` : `${w.duration_minutes} min`

/** Agrupa por semana, mantendo a ordem (do mais novo para o mais antigo). */
export function byWeek(workouts: WorkoutRead[]): { monday: string; workouts: WorkoutRead[] }[] {
  const weeks: { monday: string; workouts: WorkoutRead[] }[] = []
  for (const workout of workouts) {
    const monday = mondayOf(workout.day)
    if (weeks.at(-1)?.monday !== monday) weeks.push({ monday, workouts: [] })
    weeks.at(-1)!.workouts.push(workout)
  }
  return weeks
}
