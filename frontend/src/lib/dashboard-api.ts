import { API_BASE, request, requestBlob } from '@/lib/api'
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
function monthlyReportPath({ bank, basis, period }: DashboardResponse): string {
  const month = `${period.year}-${String(period.month).padStart(2, '0')}`
  return `/reports/monthly.csv?${new URLSearchParams({ bank, basis, month })}`
}

export const monthlyReportUrl = (data: DashboardResponse) => `${API_BASE}${monthlyReportPath(data)}`

/** Baixa o CSV passando pelo tratamento de erros, com o nome de arquivo que a API usaria. */
export async function downloadMonthlyReport(data: DashboardResponse): Promise<void> {
  const blob = await requestBlob(monthlyReportPath(data))
  const { bank, basis, period } = data
  const view = basis === 'date' ? 'compra' : 'caixa'
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `gastos-${period.year}-${String(period.month).padStart(2, '0')}-${bank}-${view}.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
