/** Leitura e exibição dos valores de um treino. Carga é contada em centésimos inteiros. */

export type Parsed<T> = { value: T } | { error: string }

const MAX_CENTS = 100_000 // 1000 kg
const STEP_CENTS = 250

function cents(typed: string): number | null {
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(typed.trim())
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

/** "4250" centésimos → "42.5", o formato que a API aceita. */
const fromCents = (value: number) => String(value / 100)

export function parseWeight(typed: string): Parsed<string | null> {
  if (!typed.trim()) return { value: null }
  const value = cents(typed)
  if (value === null) return { error: 'Use um número com até 2 casas, como 42,5.' }
  if (value > MAX_CENTS) return { error: 'A carga vai até 1000 kg.' }
  return { value: value === 0 ? null : fromCents(value) }
}

export function parseReps(typed: string): Parsed<number> {
  const value = Number(typed.trim())
  if (!/^\d{1,3}$/.test(typed.trim()) || value < 1) return { error: 'Repetições: de 1 a 999.' }
  return { value }
}

/** Texto do campo a partir do valor da API. */
export const weightText = (weight: string | null) => (weight === null ? '' : fromCents(cents(weight) ?? 0).replace('.', ','))

export function stepWeight(typed: string, direction: 1 | -1): string {
  const next = Math.min(MAX_CENTS, (cents(typed) ?? 0) + direction * STEP_CENTS)
  return next <= 0 ? '' : fromCents(next).replace('.', ',')
}

export function stepReps(typed: string, direction: 1 | -1): string {
  return String(Math.min(999, Math.max(1, (Number.parseInt(typed, 10) || 0) + direction)))
}

export const formatWeight = (weight: string | null) => (weight === null ? 'corpo' : `${weightText(weight)} kg`)

const saoPaulo = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** `AAAA-MM-DD` de agora em São Paulo. */
export const todayInSaoPaulo = (now: Date = new Date()) => saoPaulo.format(now)

/** 0 = segunda, como a API. */
export const weekdayOf = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7

const longDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: '2-digit', month: '2-digit' })

export const formatDay = (day: string) => longDay.format(new Date(`${day}T00:00:00Z`))
