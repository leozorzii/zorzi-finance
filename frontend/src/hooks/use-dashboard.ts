import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchDashboard } from '@/lib/dashboard-api'
import { queryKeys } from '@/lib/query-keys'
import type { Bank } from '@/types/bank'
import type { DateBasis } from '@/types/dashboard'

/**
 * Dashboard do cartão, mês e visão escolhidos. Ao trocar qualquer um deles, os dados anteriores
 * continuam na tela até os novos chegarem: os gráficos animam de um para o outro em vez de piscar.
 */
export const useDashboard = (bank: Bank, month: string | null, basis: DateBasis) =>
  useQuery({
    queryKey: queryKeys.dashboard(bank, month, basis),
    queryFn: ({ signal }) => fetchDashboard(bank, month, basis, signal),
    placeholderData: keepPreviousData,
  })
