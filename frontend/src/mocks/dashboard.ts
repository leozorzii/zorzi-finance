/**
 * Dados de exemplo do dashboard, já no formato que a API vai devolver
 * (ver src/types/dashboard.ts). Para trocar pela API real, basta substituir
 * `getDashboardMock` por uma chamada HTTP (TanStack Query) em lib/dashboard-api.ts.
 *
 * Os números são gerados em centavos inteiros e deterministas (sem Math.random),
 * para a soma "Todos" bater exatamente com Nubank + Inter e os testes serem estáveis.
 * Isto é código de MOCK: o cálculo de agregação aqui é trabalho do backend de verdade.
 */
import type { Bank } from '@/types/bank'
import type {
  DashboardResponse,
  Money,
  Percent,
  PeriodKey,

} from '@/types/dashboard'

const PERIOD = { year: 2026, month: 11, days_in_month: 30, today: 28 } as const
const PERIOD_KEYS: PeriodKey[] = ['week', 'month', 'year']

/* ---------- utilidades ---------- */

/** Gerador pseudoaleatório determinista (mulberry32). */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const money = (cents: number): Money => (cents / 100).toFixed(2)
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

function pct(current: number, previous: number): Percent {
  return previous === 0 ? null : (((current - previous) / previous) * 100).toFixed(1)
}

function dailySpend(seed: number, days: number, base: number, spread: number): number[] {
  const next = rng(seed)
  return Array.from({ length: days }, () => {
    const spike = next() < 0.12 ? 2.6 : 1
    return Math.round((base + (next() - 0.5) * spread) * spike)
  })
}

/* ---------- dados brutos por cartão (em centavos) ---------- */

interface Item {
  id: string
  name: string
  group: string
  month: number
}

interface BankData {
  current: number[] // dias 1..today
  previous: number[][] // mês anterior e retrasado, inteiros
  items: Item[]
  seasonal: Record<number, (number | null)[]> // ano -> 12 meses
  transactions: Record<number, number>
}

const SEASON_2025 = [0.95, 0.9, 1.0, 1.05, 1.0, 0.97, 1.08, 1.02, 0.98, 1.1, 1.07, 1.28]
const SEASON_2026 = [1.0, 0.94, 1.04, 1.1, 1.03, 1.0, 1.12, 1.06, 1.02, 1.14, 1.1]

function seasonal(base: number, shape: number[], seed: number): (number | null)[] {
  const next = rng(seed)
  return Array.from({ length: 12 }, (_, i) =>
    i < shape.length ? Math.round(base * shape[i] * (0.97 + next() * 0.06)) : null,
  )
}

type SingleBank = Exclude<Bank, 'all'>
const DATA: Record<SingleBank, BankData> = {
  nubank: {
    current: dailySpend(11, PERIOD.today, 9500, 6000),
    previous: [dailySpend(12, 31, 9100, 6000), dailySpend(13, 30, 8700, 6000)],
    items: [
      { id: 'transporte-app', name: 'Transporte por app', group: 'mobilidade', month: 41200 },
      { id: 'mercado', name: 'Mercado', group: 'alimentacao', month: 38000 },
      { id: 'restaurantes', name: 'Restaurantes e delivery', group: 'alimentacao', month: 29000 },
      { id: 'assinaturas', name: 'Assinaturas', group: 'lazer', month: 9500 },
      { id: 'lazer', name: 'Lazer e eventos', group: 'lazer', month: 14000 },
      { id: 'barbearia', name: 'Barbearia', group: 'cuidados', month: 27200 },
      { id: 'farmacia', name: 'Farmácia e saúde', group: 'cuidados', month: 12000 },
      { id: 'compras-online', name: 'Compras online', group: 'outros', month: 22000 },
      { id: 'outros', name: 'Outros', group: 'outros', month: 8000 },
    ],
    seasonal: {
      2025: seasonal(380000, SEASON_2025, 21),
      2026: seasonal(400000, SEASON_2026, 22),
    },
    transactions: { 2025: 640, 2026: 612 },
  },
  inter: {
    current: dailySpend(31, PERIOD.today, 4200, 3000),
    previous: [dailySpend(32, 31, 4000, 3000), dailySpend(33, 30, 4300, 3000)],
    items: [
      { id: 'transporte-app', name: 'Transporte por app', group: 'mobilidade', month: 9800 },
      { id: 'mercado', name: 'Mercado', group: 'alimentacao', month: 52000 },
      { id: 'restaurantes', name: 'Restaurantes e delivery', group: 'alimentacao', month: 18000 },
      { id: 'assinaturas', name: 'Assinaturas', group: 'lazer', month: 3200 },
      { id: 'lazer', name: 'Lazer e eventos', group: 'lazer', month: 6000 },
      { id: 'farmacia', name: 'Farmácia e saúde', group: 'cuidados', month: 15000 },
      { id: 'moradia', name: 'Moradia e contas', group: 'casa', month: 98000 },
      { id: 'compras-online', name: 'Compras online', group: 'outros', month: 4000 },
      { id: 'outros', name: 'Outros', group: 'outros', month: 11000 },
    ],
    seasonal: {
      2025: seasonal(250000, SEASON_2025.map((v) => 2 - v), 41),
      2026: seasonal(262000, SEASON_2026.map((v) => 2 - v), 42),
    },
    transactions: { 2025: 410, 2026: 392 },
  },
}

const GROUPS = [
  { id: 'mobilidade', name: 'Mobilidade', color_token: 'tag-1' },
  { id: 'alimentacao', name: 'Alimentação', color_token: 'tag-2' },
  { id: 'lazer', name: 'Lazer e assinaturas', color_token: 'tag-3' },
  { id: 'casa', name: 'Casa e contas', color_token: 'tag-4' },
  { id: 'cuidados', name: 'Saúde e cuidados', color_token: 'tag-5' },
  { id: 'outros', name: 'Outros', color_token: 'tag-6' },
] as const

/* Fatores que dão "semana", "ano" e o período anterior a partir do valor mensal. */
const WEEK_FACTOR = 0.235
const YEAR_FACTOR = 10.4
const PREVIOUS_FACTOR: Record<PeriodKey, number> = { week: 0.93, month: 1.02, year: 0.89 }

/** Valor de uma categoria de UM cartão num período (centavos, já arredondado). */
function periodValue(item: Item, key: PeriodKey): number {
  const jitter = 1 + ((GROUPS_ORDER.indexOf(item.id) * 7) % 5) / 100
  if (key === 'week') return Math.round(item.month * WEEK_FACTOR * jitter)
  if (key === 'year') return Math.round(item.month * YEAR_FACTOR * jitter)
  return item.month
}

/** Ordem estável das categorias, só para variar o fator de cada uma de forma determinista. */
const GROUPS_ORDER = [
  'transporte-app',
  'mercado',
  'restaurantes',
  'assinaturas',
  'lazer',
  'barbearia',
  'farmacia',
  'moradia',
  'compras-online',
  'outros',
]

/* ---------- montagem da resposta ---------- */

function banksOf(bank: Bank): SingleBank[] {
  return bank === 'all' ? ['nubank', 'inter'] : [bank]
}

function sumColumns(columns: number[][], length: number): number[] {
  return Array.from({ length }, (_, i) => sum(columns.map((c) => c[i] ?? 0)))
}

export function getDashboardMock(bank: Bank): DashboardResponse {
  const banks = banksOf(bank)
  const { today } = PERIOD

  // Card A: acumulado do mês
  const daily = sumColumns(banks.map((b) => DATA[b].current), today)
  const cumulative: number[] = []
  daily.reduce((acc, v) => {
    cumulative.push(acc + v)
    return acc + v
  }, 0)
  const total = cumulative[today - 1]
  const previousSameDay = sum(sumColumns(banks.map((b) => DATA[b].previous[0]), today))

  // Card B: uma onda por cartão
  const previousAvg = previousSameDay / today

  // Categorias: valores por cartão arredondados primeiro, depois somados ("Todos" fecha exato).
  const merged = new Map<string, { item: Item; values: Record<PeriodKey, number> }>()
  for (const b of banks) {
    for (const item of DATA[b].items) {
      const entry = merged.get(item.id) ?? {
        item: { ...item, month: 0 },
        values: { week: 0, month: 0, year: 0 },
      }
      for (const key of PERIOD_KEYS) entry.values[key] += periodValue(item, key)
      entry.item.month += item.month
      merged.set(item.id, entry)
    }
  }
  const items = [...merged.values()]
  const periodTotals = Object.fromEntries(
    PERIOD_KEYS.map((key) => [key, sum(items.map((entry) => entry.values[key]))]),
  ) as Record<PeriodKey, number>

  // Radar
  const years = [2026, 2025].map((year) => {
    const months = Array.from({ length: 12 }, (_, i) => {
      const parts = banks.map((b) => DATA[b].seasonal[year][i])
      return parts.some((p) => p === null) ? null : sum(parts as number[])
    })
    const filled = months.filter((m): m is number => m !== null)
    const previousYear = year - 1
    const hasPrevious = banks.every((b) => DATA[b].seasonal[previousYear])
    const prevMonths = hasPrevious
      ? sumColumns(banks.map((b) => DATA[b].seasonal[previousYear] as number[]), 12).slice(0, filled.length)
      : null
    const totalCents = sum(filled)
    const avg = Math.round(totalCents / filled.length)
    return {
      year,
      months: months.map((m) => (m === null ? null : money(m))),
      total: money(totalCents),
      monthly_average: money(avg),
      total_delta_pct: prevMonths ? pct(totalCents, sum(prevMonths)) : null,
      average_delta_pct: prevMonths ? pct(avg, Math.round(sum(prevMonths) / prevMonths.length)) : null,
      transaction_count: sum(banks.map((b) => DATA[b].transactions[year])),
      previous_total: prevMonths ? money(sum(prevMonths)) : null,
      by_bank: banks.map((b) => ({
        bank: b,
        total: money(sum(DATA[b].seasonal[year].filter((m): m is number => m !== null))),
      })),
    }
  })

  return {
    bank,
    currency: 'BRL',
    period: { ...PERIOD },
    month_spending: {
      total: money(total),
      average_per_day: money(Math.round(total / today)),
      delta_pct: pct(total, previousSameDay),
      daily_cumulative: cumulative.map(money),
    },
    banks_by_day: {
      average_per_day: money(Math.round(total / today)),
      delta_pct: pct(total / today, previousAvg),
      series: banks.map((b) => ({
        bank: b,
        current: DATA[b].current.map(money),
        previous: DATA[b].previous.map((month) => month.map(money)),
      })),
    },
    categories: {
      groups: GROUPS.map((g) => ({ ...g })),
      periods: PERIOD_KEYS.map((key) => ({
        key,
        total: money(periodTotals[key]),
        delta_pct: pct(periodTotals[key], Math.round(periodTotals[key] * PREVIOUS_FACTOR[key])),
        previous_total: money(Math.round(periodTotals[key] * PREVIOUS_FACTOR[key])),
      })),
      items: items.map(({ item, values }) => ({
        id: item.id,
        name: item.name,
        group_id: item.group,
        values: {
          week: money(values.week),
          month: money(values.month),
          year: money(values.year),
        },
      })),
      by_bank: banks.map((b) => {
        const row = Object.fromEntries(
          PERIOD_KEYS.map((key) => [key, money(sum(DATA[b].items.map((item) => periodValue(item, key))))]),
        ) as Record<PeriodKey, Money>
        return { bank: b, ...row }
      }),
    },
    seasonality: { years },
  }
}
