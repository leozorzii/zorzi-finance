// As regras da seção Progresso (spec 0101, "treinos como jogo"), puras. Os limites são invenção nossa.
// Aqui só calculam sobre dados inventados; quando forem ligadas aos treinos de verdade, mudam para `lib/`.
import type { DoneSet } from './rules'

export const XP_PER_RECORD = 100
export const XP_ALL_SETS = 20
export const XP_RECORDS_PER_WEEK = 5
export const XP_PER_LEVEL = 600
export const SESSIONS_PER_TRAIL_LEVEL = 8

export const GROUPS = ['Peito', 'Costas', 'Pernas', 'Ombros', 'Braços', 'Core'] as const
export type Group = (typeof GROUPS)[number]

export interface Session {
  /** `AAAA-MM-DD` */
  date: string
  /** "Musculação" ou o nome do esporte. */
  kind: string
  /** Fez todas as séries previstas. */
  completed?: boolean
  exercises?: { name: string; group: Group; sets: DoneSet[] }[]
  minutes?: number
  km?: number
}

/** A segunda-feira da semana (a semana vai de segunda a domingo). */
export function weekOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}

const byDate = <T extends { date: string }>(items: T[]) => [...items].sort((a, b) => a.date.localeCompare(b.date))

/** Só os primeiros registros de cada semana dão XP: treinar mais do que isso não acelera o nível. */
export function totalXp(sessions: Session[]): number {
  const perWeek = new Map<string, number>()
  let xp = 0
  for (const session of byDate(sessions)) {
    const week = weekOf(session.date)
    const count = perWeek.get(week) ?? 0
    perWeek.set(week, count + 1)
    if (count < XP_RECORDS_PER_WEEK) xp += XP_PER_RECORD + (session.completed ? XP_ALL_SETS : 0)
  }
  return xp
}

export function level(xp: number): { level: number; into: number } {
  return { level: 1 + Math.floor(xp / XP_PER_LEVEL), into: xp % XP_PER_LEVEL }
}

export interface Trail {
  name: string
  sessions: number
  level: number
}

const trail = (name: string, sessions: number): Trail => ({
  name,
  sessions,
  level: 1 + Math.floor(sessions / SESSIONS_PER_TRAIL_LEVEL),
})

/** Uma trilha por grupo muscular e uma por esporte; conta sessões, não séries. */
export function trails(sessions: Session[]): Trail[] {
  const muscles = GROUPS.map((group) =>
    trail(group, sessions.filter((session) => session.exercises?.some((item) => item.group === group)).length),
  )
  const sports = [...new Set(sessions.filter((session) => !session.exercises).map((session) => session.kind))]
  return [...muscles, ...sports.map((sport) => trail(sport, sessions.filter((s) => s.kind === sport).length))]
}

/** 1RM estimada (Epley). Só vale de 1 a 10 repetições, com carga. */
export function oneRepMax({ reps, weight }: DoneSet): number | null {
  if (weight === null || weight <= 0 || reps < 1 || reps > 10) return null
  return weight * (1 + reps / 30)
}

const bestMax = (sets: DoneSet[]) => Math.max(0, ...sets.map((set) => oneRepMax(set) ?? 0))

export const RANKS = ['Ferro', 'Bronze', 'Prata', 'Ouro', 'Platina'] as const

/** 1RM dividida pelo peso corporal a partir da qual vale Bronze, Prata, Ouro e Platina. */
export const LIFT_RATIOS: Record<string, readonly number[]> = {
  'Supino reto': [0.75, 1, 1.25, 1.5],
  Agachamento: [1, 1.25, 1.5, 1.75],
  'Levantamento terra': [1.25, 1.5, 1.75, 2],
  Desenvolvimento: [0.5, 0.65, 0.8, 0.95],
}

export interface Weighing {
  date: string
  kg: number
}

export interface Rank {
  /** Posição em `RANKS`. */
  index: number
  /** A melhor 1RM estimada. */
  best: number
  /** Quanto falta de 1RM, com o peso de referência de agora, para o próximo; `null` no último. */
  missing: number | null
}

interface LiftSession {
  date: string
  sets: DoneSet[]
}

/**
 * O rank de um levantamento, percorrendo o histórico em ordem: só é reavaliado numa nova melhor 1RM
 * (ou na primeira pesagem), divide pelo maior peso desde a última promoção e nunca cai.
 */
/** Entre os ranks ainda com próximo degrau, o que falta menos em proporção. */
export function closestRank<T extends { rank: Rank | null }>(items: T[]): (T & { rank: Rank & { missing: number } }) | null {
  const share = (rank: Rank) => rank.missing! / (rank.best + rank.missing!)
  const open = items.filter((item): item is T & { rank: Rank & { missing: number } } => item.rank?.missing != null)
  return open.sort((a, b) => share(a.rank) - share(b.rank))[0] ?? null
}

export function liftRank(ratios: readonly number[], history: LiftSession[], weighings: Weighing[]): Rank | null {
  // No mesmo dia, a pesagem vem antes do treino.
  const events = byDate<{ date: string; kg?: number; sets?: DoneSet[] }>([...weighings, ...history])
  let best = 0
  let index = 0
  let current: number | null = null
  let divisor = 0

  const evaluate = () => {
    if (current === null || best === 0) return
    const reached = ratios.filter((ratio) => best / divisor >= ratio - 1e-9).length
    if (reached > index) {
      index = reached
      divisor = current
    }
  }

  for (const event of events) {
    if (event.kg !== undefined) {
      const first = current === null
      current = event.kg
      divisor = Math.max(divisor, current)
      if (first) evaluate()
    } else if (event.sets) {
      const max = bestMax(event.sets)
      if (max > best) {
        best = max
        evaluate()
      }
    }
  }
  if (current === null || best === 0) return null
  const next = ratios[index]
  return { index, best, missing: next === undefined ? null : Math.max(0, next * divisor - best) }
}

/** Fora dos quatro levantamentos: a pessoa contra ela mesma. A base é o melhor das 3 primeiras sessões. */
export function personalMark(history: LiftSession[]): { unit: 'kg' | 'reps'; best: number; base: number } | null {
  if (history.length === 0) return null
  const loaded = history.some((session) => session.sets.some((set) => set.weight !== null))
  const value = (session: LiftSession) =>
    loaded ? bestMax(session.sets) : Math.max(0, ...session.sets.map((set) => set.reps))
  // Com carga, quilos e repetições não se misturam: sessão sem 1RM válida não vale zero, fica fora.
  const ordered = byDate(history).filter((session) => value(session) > 0)
  if (ordered.length === 0) return null
  return {
    unit: loaded ? 'kg' : 'reps',
    best: Math.max(...ordered.map(value)),
    base: Math.max(...ordered.slice(0, 3).map(value)),
  }
}

export const DISTANCES_KM = [3, 5, 10, 21]

/** Marcos de distância e melhor ritmo (minutos por km) de um tipo de saída. */
export function distanceMarks(sessions: Session[], kind: string) {
  const measured = sessions.filter((s) => s.kind === kind && s.km && s.km > 0 && s.minutes && s.minutes > 0)
  const longest = Math.max(0, ...measured.map((s) => s.km!))
  const best = measured.length ? measured.reduce((a, b) => (b.minutes! / b.km! < a.minutes! / a.km! ? b : a)) : null
  return { longest, reached: DISTANCES_KM.filter((km) => longest >= km), fastest: best }
}
