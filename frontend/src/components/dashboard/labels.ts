import type { BentoLabels } from '@/components/ui/analytics-bento'

/** Todos os textos internos do bento, em pt-BR. */
export const bentoLabels: BentoLabels = {
  trendSeries: 'Acumulado',
  day: (day) => `Dia ${day}`,
  currentPeriod: 'este mês',
  previousPeriods: 'Meses anteriores',
  share: 'Participação',
  spent: 'Gasto',
  noData: 'Sem gastos neste período',
  yearSelector: 'Ano',
  increase: 'aumento',
  decrease: 'queda',
  unchanged: 'sem variação',
  trendAria: (from, to) => `Gasto acumulado no mês: de ${from} no primeiro dia até ${to} no último dia considerado.`,
  wavesAria: (names) => `Gasto por dia do mês: ${names}.`,
  categoriesAria: (title, period) => `${title}, ${period}`,
  radarAria: (year) => `Gasto por mês em ${year}.`,
}

export const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
