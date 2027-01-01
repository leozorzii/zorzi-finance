// Espelha backend/app/schemas/workout.py.

export type WorkoutKind = 'strength' | 'activity'

export interface SetRead {
  id: string
  exercise_id: string
  exercise_name: string
  exercise_position: number
  set_number: number
  reps: number
  weight_kg: string | null
}

export interface WorkoutRead {
  id: string
  template_id: string | null
  kind: WorkoutKind
  title: string
  day: string
  created_at: string
  started_at: string | null
  finished_at: string | null
  duration_minutes: number | null
  effort: number | null
  note: string | null
  version: number
  device_id: string
  sets: SetRead[]
}

export interface TemplateExercise {
  exercise_id: string
  name: string
  archived: boolean
  sets: number
  target_reps: number | null
}

export interface Template {
  id: string
  name: string
  kind: WorkoutKind
  exercises: TemplateExercise[]
}

export interface Exercise {
  id: string
  name: string
  archived: boolean
}

/** As séries de um exercício num treino. */
export interface ExerciseDay {
  workout_id: string
  day: string
  sets: SetRead[]
}

export interface StartData {
  templates: Template[]
  exercises: Exercise[]
  schedule: { weekday: number; template_id: string | null }[]
  recent: { exercise_id: string; workouts: ExerciseDay[] }[]
  last_durations: { template_id: string | null; title: string; duration_minutes: number }[]
  week_start: string
  week: WorkoutRead[]
}

export interface SetValues {
  reps: number
  /** Quilos em texto decimal; `null` é o peso do corpo. */
  weight_kg: string | null
}
