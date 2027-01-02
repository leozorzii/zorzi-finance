/** Chamadas de `/workouts`, todas com tempo limite: pela rede privada caída o pedido fica pendurado. */
import { request, REQUEST_TIMEOUT_MS } from '@/lib/api'
import type {
  Exercise,
  ExerciseDay,
  StartData,
  Template,
  WorkoutKind,
  WorkoutRead,
} from '@/types/workouts'

interface Page<T> {
  workouts: T[]
  next_before: string | null
}

const cursor = (before: string | null) => (before ? `?before=${encodeURIComponent(before)}` : '')

function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  return request<T>(path, {
    method,
    timeoutMs: REQUEST_TIMEOUT_MS,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
}

export interface TemplateInput {
  name: string
  kind: WorkoutKind
  exercises: { exercise_id: string; sets: number; target_reps: number | null }[]
}

export const getStartData = () => call<StartData>('/workouts/start-data')
export const putWorkout = (id: string, body: unknown) => call<WorkoutRead>(`/workouts/${id}`, 'PUT', body)
export const deleteWorkout = (id: string) => call<WorkoutRead | undefined>(`/workouts/${id}`, 'DELETE')
export const listTemplates = () => call<Template[]>('/workouts/templates')
export const listExercises = () => call<Exercise[]>('/workouts/exercises')
export const createExercise = (name: string) => call<Exercise>('/workouts/exercises', 'POST', { name })
export const updateExercise = (id: string, changes: { name?: string; archived?: boolean }) =>
  call<Exercise>(`/workouts/exercises/${id}`, 'PATCH', changes)
export const reactivateExercise = (id: string) => updateExercise(id, { archived: false })
export const saveTemplate = (input: TemplateInput, id?: string) =>
  call<Template>(id ? `/workouts/templates/${id}` : '/workouts/templates', id ? 'PUT' : 'POST', input)
export const deleteTemplate = (id: string) => call<undefined>(`/workouts/templates/${id}`, 'DELETE')
export const listWorkouts = (before: string | null) => call<Page<WorkoutRead>>(`/workouts${cursor(before)}`)
/** Os treinos de um dia. `start-data` só traz a semana atual. */
export const listWorkoutsOfDay = (day: string) => call<Page<WorkoutRead>>(`/workouts?day=${day}`)
export const getWorkout = (id: string) => call<WorkoutRead>(`/workouts/${id}`)
export const exerciseHistory = (id: string, before: string | null) =>
  call<Page<ExerciseDay>>(`/workouts/exercises/${id}/history${cursor(before)}`)
export type Schedule = StartData['schedule']
export const getSchedule = () => call<Schedule>('/workouts/schedule')
export const saveSchedule = (days: Schedule) => call<Schedule>('/workouts/schedule', 'PUT', { days })
