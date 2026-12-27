import { API_BASE, request } from '@/lib/api'
import type { Bank } from '@/types/bank'
import type { DashboardResponse, DateBasis } from '@/types/dashboard'

/** Único ponto de acesso aos dados do dashboard. Sem `month`, o backend usa o mês atual. */
export function fetchDashboard(
  bank: Bank,
  month: string | null,
  basis: DateBasis,
  signal?: AbortSignal,
): Promise<DashboardResponse> {
  const params = new URLSearchParams({ bank, basis })
  if (month) params.set('month', month)
  return request<DashboardResponse>(`/dashboard?${params}`, { signal })
}

/** Link do CSV do mesmo período, conta e visão da resposta que está na tela. */
export function monthlyReportUrl({ bank, basis, period }: DashboardResponse): string {
  const month = `${period.year}-${String(period.month).padStart(2, '0')}`
  return `${API_BASE}/reports/monthly.csv?${new URLSearchParams({ bank, basis, month })}`
}
