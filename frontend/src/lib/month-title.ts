import type { DashboardResponse } from '@/types/dashboard'

export function monthTitle({ year, month }: DashboardResponse['period']): string {
  const text = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** O mês que está na tela: o do endereço ou, sem ele, o que o backend devolveu. */
export function shownMonth(month: string | null, data: DashboardResponse | undefined): string {
  return month ?? (data ? `${data.period.year}-${String(data.period.month).padStart(2, '0')}` : '')
}
