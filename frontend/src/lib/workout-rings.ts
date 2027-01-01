/** Os números do card de anéis e da lista do dia (spec 0101). Conta o servidor e os rascunhos. */
import type { StartData, WorkoutKind } from '@/types/workouts'
import type { DraftRecord } from './training-store'
import { weekdayOf } from './workout-values'

export interface Ring {
  done: number
  /** 0 = nada previsto: só o trilho. */
  planned: number
  text: string
}

interface Made {
  day: string
  kind: WorkoutKind
  templateId: string | null
  /** O exercício de cada série. */
  sets: string[]
}

export function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - weekdayOf(day))
  return date.toISOString().slice(0, 10)
}

function madeThisWeek(data: StartData, drafts: DraftRecord[], today: string): Made[] {
  const onDevice = new Set(drafts.map((d) => d.workout.id))
  const server = data.week
    .filter((w) => !onDevice.has(w.id))
    .map((w) => ({ day: w.day, kind: w.kind, templateId: w.template_id, sets: w.sets.map((s) => s.exercise_id) }))
  const local = drafts
    .filter((d) => !d.removed)
    .map(({ workout }) => ({
      day: workout.day,
      kind: workout.kind,
      templateId: workout.template_id,
      sets: workout.exercises.flatMap((e) => e.sets.map(() => e.exercise_id)),
    }))
    // Treino de musculação aberto sem série ainda não é um treino.
    .filter((w) => w.kind === 'activity' || w.sets.length > 0)
  const monday = mondayOf(today)
  return [...server, ...local].filter((w) => mondayOf(w.day) === monday)
}

const ring = (done: number, planned: number): Ring => ({
  done,
  planned,
  text: planned ? `${done} de ${planned}` : done ? `${done} ${done === 1 ? 'treino' : 'treinos'}` : 'descanso',
})

export function weekRings(data: StartData, drafts: DraftRecord[], today: string) {
  const made = madeThisWeek(data, drafts, today)
  const templates = new Map(data.templates.map((t) => [t.id, t]))
  const week = (kind: WorkoutKind) =>
    ring(
      new Set(made.filter((w) => w.kind === kind).map((w) => w.day)).size,
      data.schedule.filter((s) => templates.get(s.template_id ?? '')?.kind === kind).length,
    )

  const plan = templates.get(data.schedule.find((s) => s.weekday === weekdayOf(today))?.template_id ?? '')
  const todays = made.filter((w) => w.day === today)
  let todayRing = ring(todays.length, 0)
  let list: { name: string; status: string }[] = []
  if (plan?.kind === 'activity') {
    const played = todays.some((w) => w.templateId === plan.id)
    todayRing = ring(played ? 1 : 0, 1)
    list = [{ name: plan.name, status: played ? 'feita' : 'pendente' }]
  } else if (plan) {
    const sets = todays.filter((w) => w.templateId === plan.id).flatMap((w) => w.sets)
    todayRing = ring(
      sets.length,
      plan.exercises.reduce((total, e) => total + e.sets, 0),
    )
    list = plan.exercises.map((e) => ({
      name: e.name,
      status: `${sets.filter((id) => id === e.exercise_id).length}/${e.sets}`,
    }))
  }
  return { strength: week('strength'), activity: week('activity'), today: todayRing, list }
}
