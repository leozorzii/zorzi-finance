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
