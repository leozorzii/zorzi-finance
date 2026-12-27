import { CircleCheck, CircleDashed, CircleX, TriangleAlert, type LucideIcon } from 'lucide-react'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import type { Goal, GoalProgress, GoalStatus, GoalVersion } from '@/types/api'

const { moneyExact } = makeFormatters()
export const money = (value: string) => moneyExact(toNumber(value))

// Em UTC dos dois lados: o mês nunca escorrega por causa do fuso do navegador.
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export const goalName = (goal: Goal) =>
  goal.kind === 'total' ? 'Total do mês' : goal.kind === 'saving' ? 'Meta de aporte' : (goal.category?.name ?? '')

export function periodLabel(goal: Goal, progress: GoalProgress): string {
  if (goal.period === 'week') return `${formatDate(progress.start)} a ${formatDate(progress.end)}`
  return monthName.format(new Date(`${progress.start}T00:00:00Z`))
}

/**
 * A primeira mudança já marcada para depois de `start`, que editar ou encerrar apagaria. Conta também
 * a versão vazia: sem ela, o valor de dezembro valeria para sempre. (ISO compara como texto.)
 */
export const nextVersion = (versions: GoalVersion[], start: string) =>
  versions.find((version) => version.starts_on > start)

/**
 * O dia em que o período começa (dia 1 ou segunda-feira), como o backend grava. `null` se a data está
 * incompleta: em alguns navegadores o campo de mês é um texto comum.
 */
export function periodStart(period: Goal['period'], day: string): string | null {
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  if (period === 'week') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  else date.setUTCDate(1)
  return date.toISOString().slice(0, 10)
}

/** "fevereiro de 2027", ou a data completa numa meta semanal. */
export const startLabel = (period: Goal['period'], startsOn: string) =>
  period === 'week' ? formatDate(startsOn) : monthName.format(new Date(`${startsOn}T00:00:00Z`))

/** Estado sempre com texto e ícone, nunca só a cor. */
export const STATUS: Record<GoalStatus, { label: string; icon: LucideIcon; text: string; bar: string }> = {
  ok: { label: 'Dentro do limite', icon: CircleCheck, text: 'text-positive', bar: 'bg-positive' },
  warning: { label: 'Atenção', icon: TriangleAlert, text: 'text-warning', bar: 'bg-warning' },
  over: { label: 'Estourou', icon: CircleX, text: 'text-negative', bar: 'bg-negative' },
  pending: { label: 'Em andamento', icon: CircleDashed, text: 'text-muted-foreground', bar: 'bg-bank-accent' },
  reached: { label: 'Atingida', icon: CircleCheck, text: 'text-positive', bar: 'bg-positive' },
}

/** Resultado de um período que já terminou. */
export function outcome(status: GoalStatus) {
  const met = status !== 'over' && status !== 'pending'
  return met
    ? { label: 'Batida', icon: CircleCheck, text: 'text-positive' }
    : { label: status === 'over' ? 'Estourou' : 'Não batida', icon: CircleX, text: 'text-negative' }
}

/** plural(1, 'meta', 'metas') -> "1 meta" */
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** "Restam R$ 10,00": o sinal vira palavra. */
export function remainingText(goal: Goal, progress: GoalProgress): string {
  const passed = progress.remaining.startsWith('-')
  const value = money(progress.remaining.replace('-', ''))
  if (goal.kind === 'saving') {
    if (progress.status !== 'reached') return `Faltam ${value}`
    return passed ? `${value} além da meta` : 'Meta completa'
  }
  return passed ? `Passou ${value}` : `Restam ${value}`
}
