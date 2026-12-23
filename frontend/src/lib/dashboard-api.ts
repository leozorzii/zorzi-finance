import { API_BASE, request } from '@/lib/api'
import type { Bank } from '@/types/bank'
import type { DashboardResponse } from '@/types/dashboard'

export type Basis = 'date' | 'effective_date'

export function dashboardQuery(bank: Bank, month: string, basis: Basis) {
  const params = new URLSearchParams({ bank, month, basis })
  return {
    queryKey: ['dashboard', bank, month, basis],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      request<DashboardResponse>(`/dashboard?${params}`, { signal }),
  }
}

export const reportUrl = (bank: Bank, month: string, basis: Basis) =>
  `${API_BASE}/reports/monthly.csv?${new URLSearchParams({ bank, month, basis })}`
