import { request, sendJson } from '@/lib/api'
import type {
  Account,
  AccountInput,
  BillPayments,
  AccountUpdate,
  AccountUpdated,
  Category,
  CategoryInput,
  FixedExpenseInput,
  FixedExpenses,
  PaymentInput,
  GoalInput,
  Goals,
  ImportConfirm,
  ImportLog,
  ImportPreview,
  InvestmentInput,
  Investments,
  MovementInput,
  RatesRefresh,
  Installments,
  PlanChoices,
  PlanImport,
  PlanPreview,
  Rule,
  RuleChangeChoice,
  RuleCondition,
  RuleInput,
  RuleRun,
  RuleRunPreview,
  RuleTestResult,
  Transaction,
  TransactionFilters,
  TransactionList,
} from '@/types/api'

export const fetchAccounts = () => request<Account[]>('/accounts')

export const fetchCategories = () => request<Category[]>('/categories')

export const createCategory = (data: CategoryInput) => sendJson<Category>('POST', '/categories', data)

export const updateCategory = (id: string, data: CategoryInput) =>
  sendJson<Category>('PATCH', `/categories/${id}`, data)

export const deleteCategory = (id: string) => request<void>(`/categories/${id}`, { method: 'DELETE' })

export const fetchImports = () => request<ImportLog[]>('/imports')

export const fetchInstallments = () => request<Installments>('/installments')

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
  if (filters.basis === 'effective_date') params.set('basis', filters.basis)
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
  sendJson<Transaction>('PATCH', `/transactions/${id}/note`, { note })

export const updateTransactionCategory = (id: string, categoryId: string | null) =>
  sendJson<Transaction>('PATCH', `/transactions/${id}/category`, { category_id: categoryId })

/* ---------- Contas ---------- */

export const createAccount = (data: AccountInput) => sendJson<Account>('POST', '/accounts', data)

export const updateAccount = (id: string, data: AccountUpdate) =>
  sendJson<AccountUpdated>('PATCH', `/accounts/${id}`, data)

export const deleteAccount = (id: string) => request<void>(`/accounts/${id}`, { method: 'DELETE' })

/* ---------- Pagamentos de fatura ---------- */

export const fetchBillPayments = () => request<BillPayments>('/bill-payments')

export const linkBillPayment = (paymentId: string, receiptId: string, requireUnique = false) =>
  sendJson<{ pair_id: string }>('POST', '/bill-payments/links', {
    payment_id: paymentId,
    receipt_id: receiptId,
    ...(requireUnique && { require_unique: true }),
  })

export const unlinkBillPayment = (pairId: string) =>
  request<void>(`/bill-payments/links/${pairId}`, { method: 'DELETE' })

/* ---------- Regras ---------- */

export const fetchRules = () => request<Rule[]>('/rules')

export const createRule = (data: RuleInput) => sendJson<Rule>('POST', '/rules', data)

export const updateRule = (id: string, data: Partial<RuleInput> & { is_active?: boolean }) =>
  sendJson<Rule>('PATCH', `/rules/${id}`, data)

export const deleteRule = (id: string) => request<void>(`/rules/${id}`, { method: 'DELETE' })

export const reorderRules = (ids: string[]) => sendJson<Rule[]>('PUT', '/rules/order', { ids })

export const testRule = (conditions: RuleCondition[], categoryId: string | null) =>
  sendJson<RuleTestResult>('POST', '/rules/test', { conditions, category_id: categoryId })

/* ---------- Reaplicar regras ao histórico ---------- */

export const fetchRuleRunPreview = () => request<RuleRunPreview>('/rule-runs/preview')

export const fetchRuleRuns = () => request<RuleRun[]>('/rule-runs')

export const applyRuleRun = (changes: RuleChangeChoice[]) => sendJson<RuleRun>('POST', '/rule-runs', { changes })

export const undoRuleRun = (id: string) =>
  request<{ restored: number; skipped: number }>(`/rule-runs/${id}`, { method: 'DELETE' })

/* ---------- Metas ---------- */

export const fetchGoals = (month: string | null) => request<Goals>(month ? `/goals?month=${month}` : '/goals')

export const createGoal = (data: GoalInput) => sendJson<{ id: string }>('POST', '/goals', data)

export const updateGoal = (id: string, data: GoalInput) => sendJson<{ id: string }>('PUT', `/goals/${id}`, data)

export const endGoal = (id: string) => request<void>(`/goals/${id}`, { method: 'DELETE' })

/* ---------- Plano anual ---------- */

function planForm(file: File, choices: PlanChoices) {
  const form = new FormData()
  form.append('file', file)
  form.append('choices', JSON.stringify(choices))
  return form
}

export const previewPlan = (file: File, choices: PlanChoices) =>
  request<PlanPreview>('/plan-imports/preview', { method: 'POST', body: planForm(file, choices) })

export const confirmPlan = (file: File, choices: PlanChoices) =>
  request<PlanImport>('/plan-imports', { method: 'POST', body: planForm(file, choices) })

export const fetchPlanImports = () => request<PlanImport[]>('/plan-imports')

export const undoPlanImport = (id: string) =>
  request<{ removed: number; kept: number }>(`/plan-imports/${id}`, { method: 'DELETE' })

/* ---------- Gastos fixos ---------- */

export const fetchFixedExpenses = (month: string | null) =>
  request<FixedExpenses>(month ? `/fixed-expenses?month=${month}` : '/fixed-expenses')

export const createFixedExpense = (data: FixedExpenseInput) =>
  sendJson<{ id: string }>('POST', '/fixed-expenses', data)

export const updateFixedExpense = (id: string, data: FixedExpenseInput) =>
  sendJson<{ id: string }>('PUT', `/fixed-expenses/${id}`, data)

export const endFixedExpense = (id: string) => request<void>(`/fixed-expenses/${id}`, { method: 'DELETE' })

export const payFixedExpense = (id: string, month: string, data: PaymentInput) =>
  sendJson<void>('PUT', `/fixed-expenses/${id}/months/${month}/payment`, data)

export const linkFixedPayment = (id: string, month: string, transactionId: string) =>
  sendJson<void>('PUT', `/fixed-expenses/${id}/months/${month}/link`, { transaction_id: transactionId })

export const unpayFixedExpense = (id: string, month: string) =>
  request<void>(`/fixed-expenses/${id}/months/${month}/payment`, { method: 'DELETE' })

/* ---------- Investimentos ---------- */

export const fetchInvestments = () => request<Investments>('/investments')

export const refreshRates = () => request<RatesRefresh>('/investments/rates/refresh', { method: 'POST' })

export const createInvestment = (data: InvestmentInput) => sendJson<{ id: string }>('POST', '/investments', data)

export const updateInvestment = (id: string, data: InvestmentInput) =>
  sendJson<{ id: string }>('PUT', `/investments/${id}`, data)

export const deleteInvestment = (id: string) => request<void>(`/investments/${id}`, { method: 'DELETE' })

export const addMovement = (investmentId: string, data: MovementInput) =>
  sendJson<{ id: string }>('POST', `/investments/${investmentId}/movements`, data)

export const removeMovement = (investmentId: string, movementId: string) =>
  request<void>(`/investments/${investmentId}/movements/${movementId}`, { method: 'DELETE' })
