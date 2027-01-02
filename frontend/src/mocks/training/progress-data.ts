// O histórico datado da demo, montado a partir dos mesmos dados dos outros blocos fictícios.
import { daysAgo } from '../dates'
import { WEIGHTS } from '../health/data'
import { EXERCISES, FOOTVOLLEY, OTHER_LIFTS, OUTINGS } from './data'
import type { Group, Session, Weighing } from './progress'

const GROUP_OF: Record<string, Group> = {
  'Supino reto': 'Peito',
  Agachamento: 'Pernas',
  Flexão: 'Peito',
  'Levantamento terra': 'Costas',
  Desenvolvimento: 'Ombros',
  'Rosca direta': 'Braços',
}

/** `AAAA-MM-DD` de tantos dias atrás, no fuso do navegador. */
export function isoDaysAgo(days: number): string {
  const date = daysAgo(days)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

const LIFTS = [...EXERCISES, ...OTHER_LIFTS]

export const liftHistory = LIFTS.map(({ name, history }) => ({
  name,
  history: history.map((done) => ({ date: isoDaysAgo(done.daysAgo), sets: done.sets })),
}))

function strength(days: number): Session {
  const done = LIFTS.flatMap(({ name, plan, history }) => {
    const sets = history.find((item) => item.daysAgo === days)?.sets
    return sets ? [{ name, plan, sets }] : []
  })
  return {
    date: isoDaysAgo(days),
    kind: 'Musculação',
    completed: done.every(({ plan, sets }) => sets.filter((set) => set.reps >= plan.reps).length >= plan.sets),
    exercises: done.map(({ name, sets }) => ({ name, group: GROUP_OF[name], sets })),
  }
}

export const SESSIONS: Session[] = [
  ...[...new Set(LIFTS.flatMap(({ history }) => history.map((done) => done.daysAgo)))].map(strength),
  ...OUTINGS.map((outing) => ({
    date: isoDaysAgo(outing.daysAgo),
    kind: outing.kind,
    minutes: outing.minutes,
    km: 'km' in outing ? outing.km : undefined,
  })),
  ...FOOTVOLLEY.map(({ daysAgo: days, minutes }) => ({ date: isoDaysAgo(days), kind: 'Futevôlei', minutes })),
]

/** As pesagens de Saúde: as duas telas mostram o mesmo peso. */
export const WEIGHINGS: Weighing[] = WEIGHTS.map(([days, kg]) => ({ date: isoDaysAgo(days), kg }))
