import type { LocalWorkout } from '@/lib/training-store'
import type { SetValues, StartData, Template, WorkoutRead } from '@/types/workouts'

export function template(over: Partial<Template> = {}): Template {
  return {
    id: 'treino-a',
    name: 'Treino A',
    kind: 'strength',
    exercises: [{ exercise_id: 'supino', name: 'Supino', archived: false, sets: 2, target_reps: 10 }],
    ...over,
  }
}

export function startData(over: Partial<StartData> = {}): StartData {
  return {
    templates: [],
    exercises: [{ id: 'supino', name: 'Supino', archived: false }],
    schedule: Array.from({ length: 7 }, (_, weekday) => ({ weekday, template_id: null })),
    recent: [],
    last_durations: [],
    week_start: '2026-12-28',
    week: [],
    ...over,
  }
}

export function draftWorkout({
  sets = [{ reps: 10, weight_kg: '40' }],
  ...over
}: Partial<Omit<LocalWorkout, 'exercises'>> & { sets?: SetValues[] } = {}): LocalWorkout {
  return {
    id: 'w1',
    template_id: 'treino-a',
    kind: 'strength',
    title: 'Treino A',
    day: '2027-01-01',
    started_at: '2027-01-01T10:00:00.000Z',
    finished_at: null,
    duration_minutes: null,
    effort: null,
    note: null,
    exercises: [
      {
        exercise_id: 'supino',
        name: 'Supino',
        planned: 2,
        target_reps: 10,
        reference: [],
        sets: sets.map((set, index) => ({ id: `s${index + 1}`, seq: 0, ...set })),
      },
    ],
    ...over,
  }
}

export function serverWorkout(over: Partial<WorkoutRead> = {}): WorkoutRead {
  return {
    id: 'w1',
    template_id: 'treino-a',
    kind: 'strength',
    title: 'Treino A',
    day: '2027-01-01',
    created_at: '2027-01-01T10:00:00Z',
    started_at: null,
    finished_at: null,
    duration_minutes: null,
    effort: null,
    note: null,
    version: 3,
    device_id: 'outro-aparelho',
    sets: [
      { id: 'srv', exercise_id: 'supino', exercise_name: 'Supino', exercise_position: 1, set_number: 1, reps: 6, weight_kg: '50.00' },
    ],
    ...over,
  }
}
