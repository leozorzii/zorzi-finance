import { useCallback, useEffect, useState } from 'react'
import { fetchDashboard } from '@/lib/dashboard-api'
import type { Bank } from '@/types/bank'
import type { DashboardResponse } from '@/types/dashboard'

export type DashboardStatus = 'loading' | 'refreshing' | 'error' | 'success'

interface Settled {
  key: string
  data?: DashboardResponse
  failed?: boolean
}

/**
 * Carrega o dashboard do cartão escolhido. Ao trocar de cartão, mantém os dados anteriores na tela
 * (status "refreshing") para os gráficos animarem de um cartão para o outro em vez de piscar.
 * Será substituído por TanStack Query quando houver API; a assinatura pode ficar igual.
 */
export function useDashboard(bank: Bank) {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled | null>(null)
  const key = `${bank}:${attempt}`

  useEffect(() => {
    const controller = new AbortController()
    fetchDashboard(bank, controller.signal)
      .then((data) => setSettled({ key, data }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setSettled((previous) => ({ key, data: previous?.data, failed: true }))
      })
    return () => controller.abort()
  }, [bank, key])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  const current = settled?.key === key
  const status: DashboardStatus = current
    ? settled.failed
      ? 'error'
      : 'success'
    : settled?.data
      ? 'refreshing'
      : 'loading'

  return { data: settled?.data, status, retry }
}
