import { request } from '@/lib/api'
import type {
  Account,
  Category,
  ImportConfirm,
  ImportLog,
  ImportPreview,
  Transaction,
  TransactionFilters,
  TransactionList,
} from '@/types/api'

export const fetchAccounts = () => request<Account[]>('/accounts')

export const fetchCategories = () => request<Category[]>('/categories')

export const fetchImports = () => request<ImportLog[]>('/imports')

function importForm(accountId: string, file: File, overrides?: Record<string, string>) {
  const form = new FormData()
  form.append('account_id', accountId)
  form.append('file', file)
  if (overrides) form.append('category_overrides', JSON.stringify(overrides))
  return form
}

export const previewImport = (accountId: string, file: File) =>
  request<ImportPreview>('/imports/preview', { method: 'POST', body: importForm(accountId, file) })

export const confirmImport = (accountId: string, file: File, overrides: Record<string, string>) =>
  request<ImportConfirm>('/imports', { method: 'POST', body: importForm(accountId, file, overrides) })

export const undoImport = (importId: string) =>
  request<{ removed: number }>(`/imports/${importId}`, { method: 'DELETE' })

/** Monta a query string da lista de transações, omitindo filtros vazios. */
export function transactionsQuery(filters: TransactionFilters): string {
  const params = new URLSearchParams()
  if (filters.accountId) params.set('account_id', filters.accountId)
  if (filters.categoryId) params.set('category_id', filters.categoryId)
  if (filters.dateFrom) params.set('date_from', filters.dateFrom)
  if (filters.dateTo) params.set('date_to', filters.dateTo)
  if (filters.q?.trim()) params.set('q', filters.q.trim())
  if (filters.excludeFromReports !== undefined) {
    params.set('exclude_from_reports', String(filters.excludeFromReports))
  }
  params.set('limit', String(filters.limit))
  params.set('offset', String(filters.offset))
  return params.toString()
}

export const fetchTransactions = (filters: TransactionFilters) =>
  request<TransactionList>(`/transactions?${transactionsQuery(filters)}`)

export const updateTransactionNote = (id: string, note: string | null) =>
  request<Transaction>(`/transactions/${id}/note`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })

export const updateTransactionCategory = (id: string, categoryId: string | null) =>
  request<Transaction>(`/transactions/${id}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category_id: categoryId }),
  })
