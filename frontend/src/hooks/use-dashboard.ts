import { useQuery } from '@tanstack/react-query'
import type { Bank } from '@/types/bank'
import { dashboardQuery, type Basis } from '@/lib/dashboard-api'

export function useDashboard(bank: Bank, month: string, basis: Basis) {
  const result = useQuery(dashboardQuery(bank, month, basis))
  return {
    data: result.data,
    status: result.isPending ? 'loading' : result.isFetching ? 'refreshing' : result.status,
    retry: () => void result.refetch(),
  }
}
