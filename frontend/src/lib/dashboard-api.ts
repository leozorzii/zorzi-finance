import { request } from '@/lib/api'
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
