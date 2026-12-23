import type { TransactionFilters } from '@/types/api'

/** Chaves do TanStack Query num só lugar: invalidar `['transactions']` pega todas as listas. */
export const queryKeys = {
  rules: ['rules'] as const,
  dashboard: ['dashboard'] as const,
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
  imports: ['imports'] as const,
  transactionsAll: ['transactions'] as const,
  transactions: (filters: TransactionFilters) => ['transactions', filters] as const,
}
