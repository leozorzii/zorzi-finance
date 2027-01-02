import { useQueries, useQuery } from '@tanstack/react-query'
import { useCategories } from '@/hooks/use-reference-data'
import { fetchBillPayments, fetchFixedExpenses, fetchInvestments, fetchTransactions } from '@/lib/api-client'
import { currentMonth, shiftMonth } from '@/lib/month-range'
import { queryKeys } from '@/lib/query-keys'
import type { FixedOccurrence, PaymentSuggestion, TransactionFilters } from '@/types/api'

export interface FixedReview {
  month: string
  item: FixedOccurrence
}

/** Um grupo por pagamento da conta: com mais de um candidato, continua sendo uma coisa a revisar. */
export function groupByPayment(suggestions: PaymentSuggestion[]): PaymentSuggestion[][] {
  const groups = new Map<string, PaymentSuggestion[]>()
  for (const item of suggestions) {
    const id = item.payment.transaction_id
    groups.set(id, [...(groups.get(id) ?? []), item])
  }
  return [...groups.values()]
}

/**
 * Tudo o que espera uma decisão (spec 0140). Cada parte é uma consulta que pode falhar sozinha; `count`
 * soma só as que responderam, e `failed` diz que o número pode estar incompleto.
 */
export function useReviewQueue() {
  const categories = useCategories()
  const pendingFilters: TransactionFilters[] = (categories.data ?? [])
    .filter((category) => category.kind === 'pending')
    .map((category) => ({ categoryId: category.id, limit: 50, offset: 0 }))
  const transactions = useQueries({
    queries: pendingFilters.map((filters) => ({
      queryKey: queryKeys.transactions(filters),
      queryFn: () => fetchTransactions(filters),
    })),
  })
  const bills = useQuery({ queryKey: queryKeys.billPayments, queryFn: fetchBillPayments })
  const investments = useQuery({ queryKey: queryKeys.investments, queryFn: fetchInvestments })
  // A API de gastos fixos é por mês. O extrato costuma chegar depois que o mês vira, então olha dois.
  const months = [shiftMonth(currentMonth(), -1), currentMonth()]
  const fixed = useQueries({
    queries: months.map((month) => ({
      queryKey: queryKeys.fixedExpenses(month),
      queryFn: () => fetchFixedExpenses(month),
    })),
  })

  const pendingTransactions = transactions.flatMap((query) => query.data?.items ?? [])
  const pendingTotal = transactions.reduce((sum, query) => sum + (query.data?.total ?? 0), 0)
  const payments = groupByPayment(bills.data?.suggestions ?? [])
  const movements = investments.data?.pending ?? []
  const fixedItems: FixedReview[] = fixed.flatMap((query, index) =>
    (query.data?.items ?? [])
      .filter((item) => item.status !== 'paid' && item.suggestions.length > 0)
      .map((item) => ({ month: months[index], item })),
  )
  const queries = [categories, ...transactions, bills, investments, ...fixed]

  return {
    categories,
    transactions,
    bills,
    investments,
    fixed,
    pendingTransactions,
    pendingTotal,
    payments,
    movements,
    fixedItems,
    count: pendingTotal + payments.length + movements.length + fixedItems.length,
    loading: queries.some((query) => query.isPending),
    failed: queries.some((query) => query.isError),
    retry: () => queries.filter((query) => query.isError).forEach((query) => void query.refetch()),
  }
}
