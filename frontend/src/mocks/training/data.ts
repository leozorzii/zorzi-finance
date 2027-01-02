// Tudo inventado. Histórico do mais recente para o mais antigo.
import type { Done } from './rules'

const sessions = (weights: (number | null)[], reps = [10, 10, 10]): Done[] =>
  weights.map((weight, index) => ({ daysAgo: 4 + index * 7, sets: reps.map((count) => ({ reps: count, weight })) }))

export const EXERCISES: { name: string; plan: { sets: number; reps: number }; history: Done[] }[] = [
  { name: 'Supino reto', plan: { sets: 3, reps: 10 }, history: sessions([37.5, 37.5, 35, 35, 32.5, 32.5]) },
  { name: 'Agachamento', plan: { sets: 3, reps: 10 }, history: sessions([47.5, 45, 45, 42.5, 40, 40]) },
  { name: 'Flexão', plan: { sets: 2, reps: 12 }, history: sessions([null, null, null], [14, 12]) },
]

export const OUTINGS = [
  { kind: 'Corrida', daysAgo: 5, minutes: 32, km: 5.2, effort: 7 },
  { kind: 'Caminhada', daysAgo: 8, minutes: 45, km: 4.1, effort: 3 },
  { kind: 'Corrida', daysAgo: 12, minutes: 30, effort: 6 },
] as const

/** Os exercícios que só aparecem no Progresso: os outros dois levantamentos do rank e um com carga. */
export const OTHER_LIFTS: { name: string; plan: { sets: number; reps: number }; history: Done[] }[] = [
  { name: 'Levantamento terra', plan: { sets: 3, reps: 8 }, history: sessions([90, 87.5, 85, 82.5, 80, 80], [8, 8, 8]) },
  { name: 'Desenvolvimento', plan: { sets: 3, reps: 8 }, history: sessions([35, 32.5, 32.5, 30, 30, 27.5], [8, 8, 8]) },
  { name: 'Rosca direta', plan: { sets: 3, reps: 10 }, history: sessions([14, 14, 12, 12, 10, 10]) },
]

/** Futevôlei: dias atrás e duração. */
export const FOOTVOLLEY: { daysAgo: number; minutes: number }[] = [2, 9, 16, 23].map((daysAgo) => ({
  daysAgo,
  minutes: 90,
}))
