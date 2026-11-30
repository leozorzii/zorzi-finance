import { useQuery } from '@tanstack/react-query'
import { fetchAccounts, fetchCategories } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'

/** Contas e categorias mudam pouco: ficam em cache por 5 minutos. */
export const useAccounts = () =>
  useQuery({ queryKey: queryKeys.accounts, queryFn: fetchAccounts, staleTime: 5 * 60_000 })

export const useCategories = () =>
  useQuery({ queryKey: queryKeys.categories, queryFn: fetchCategories, staleTime: 5 * 60_000 })
