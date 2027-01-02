// Tudo inventado.
import { Calculator, Code, FlaskConical, Languages } from 'lucide-react'
import { daysAgo } from '../dates'

export const SUBJECTS = [
  { id: 'calculo', name: 'Cálculo II', icon: Calculator, goalHours: 5 },
  { id: 'estruturas', name: 'Estruturas de dados', icon: Code, goalHours: 4 },
  { id: 'ingles', name: 'Inglês', icon: Languages, goalHours: 2 },
  { id: 'fisica', name: 'Física', icon: FlaskConical, goalHours: 3 },
]

export interface Session {
  subject: string
  daysAgo: number
  start: string
  minutes: number
}

// Dia da semana (0 = segunda; negativo = semana passada), matéria, início e duração.
const PLAN: [number, string, string, number][] = [
  [0, 'calculo', '19:00', 90],
  [1, 'estruturas', '19:00', 90],
  [1, 'ingles', '21:00', 40],
  [2, 'calculo', '14:00', 60],
  [3, 'estruturas', '18:30', 120],
  [4, 'fisica', '09:00', 45],
  [5, 'estruturas', '10:00', 60],
  [-4, 'calculo', '19:00', 120],
  [-3, 'ingles', '21:00', 45],
  [-2, 'fisica', '09:00', 60],
]

/** 0 = segunda. */
export const weekdayIndex = (date: Date) => (date.getDay() + 6) % 7

/** As sessões até hoje, da mais recente para a mais antiga: nenhuma no futuro. */
export function sessions(today: Date): Session[] {
  const index = weekdayIndex(today)
  return PLAN.filter(([day]) => day <= index)
    .map(([day, subject, start, minutes]) => ({ subject, start, minutes, daysAgo: index - day }))
    .sort((a, b) => a.daysAgo - b.daysAgo || b.start.localeCompare(a.start))
}

/** Só as desta semana (de segunda até hoje). */
export const thisWeek = (all: Session[], today: Date) => all.filter((session) => session.daysAgo <= weekdayIndex(today))

export const total = (list: Session[]) => list.reduce((sum, session) => sum + session.minutes, 0)

export const subjectOf = (id: string) => SUBJECTS.find((subject) => subject.id === id)!

export const weekStart = (today: Date) => daysAgo(weekdayIndex(today), today)
