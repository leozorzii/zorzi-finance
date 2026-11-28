import { getDashboardMock } from '@/mocks/dashboard'
import type { Bank } from '@/types/bank'
import type { DashboardResponse } from '@/types/dashboard'

/**
 * Único ponto de acesso aos dados do dashboard. Hoje devolve o mock; quando o endpoint
 * existir, troque o corpo por um `fetch` (e envolva em `useQuery` do TanStack Query).
 * Dinheiro continua string decimal; o front só converte para exibir.
 */
export async function fetchDashboard(bank: Bank, signal?: AbortSignal): Promise<DashboardResponse> {
  // Pequena espera para exercitar o estado de carregamento.
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 250)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('Requisição cancelada', 'AbortError'))
    })
  })
  return getDashboardMock(bank)
}
