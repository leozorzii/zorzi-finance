import { useSearchParams } from 'react-router'
import { monthRange } from '@/lib/month-range'
import type { DateBasis } from '@/types/dashboard'

/** Mês e visão ficam no endereço (?mes=2026-11&visao=caixa): dá para voltar, recarregar e salvar. */
export function useDashboardParams() {
  const [params, setParams] = useSearchParams()
  const monthParam = params.get('mes')
  const month = monthParam && monthRange(monthParam) ? monthParam : null
  const basis: DateBasis = params.get('visao') === 'caixa' ? 'effective_date' : 'date'

  function setParam(name: string, value: string | null) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  return {
    month,
    basis,
    /** `?...` do endereço atual, para levar os filtros a outra tela. */
    search: params.size > 0 ? `?${params}` : '',
    setMonth: (next: string) => setParam('mes', next),
    setBasis: (next: DateBasis) => setParam('visao', next === 'effective_date' ? 'caixa' : null),
  }
}
