// Tipos que espelham os schemas do backend (snake_case). Dinheiro é sempre string decimal.

export type Condition = { field: string; op: string; value: string }
export interface Rule {
  id: string
  name: string
  priority: number
  is_active: boolean
  conditions: Condition[]
  actions: { set_category: string }
}

export type Money = string

export type AccountType = 'checking' | 'credit_card'

export interface Account {
  id: string
  name: string
  type: AccountType
  closing_day: number | null
  due_day: number | null
  institution: string
}

export interface Category {
  id: string
  name: string
  color: string | null
  kind: 'expense' | 'income' | 'transfer' | 'investment' | 'pending'
}

export type PreviewStatus = 'new' | 'duplicate'

export interface ImportPreviewRow {
  index: number
  date: string
  effective_date: string
  description: string
  original_title: string
  bank_type: string | null
  amount: Money
  type: 'debit' | 'credit'
  installment_number: number | null
  total_installments: number | null
  is_bill_payment: boolean
  category_id: string | null
  status: PreviewStatus
}

export interface ImportPreview {
  format: string
  account_id: string
  new_count: number
  duplicate_count: number
  rows: ImportPreviewRow[]
}

export interface ImportConfirm {
  import_id: string | null
  imported: number
  skipped_duplicates: number
}

export interface ImportLog {
  id: string
  account_id: string
  filename: string
  format: string
  transaction_count: number
  total_credit: Money
  total_debit: Money
  created_at: string
}

export interface Transaction {
  id: string
  account_id: string
  category_id: string | null
  description: string
  bank_type: string | null
  note: string | null
  amount: Money
  date: string
  effective_date: string
  type: 'debit' | 'credit'
  installment_number: number | null
  total_installments: number | null
  exclude_from_reports: boolean
  import_id: string | null
}

export interface TransactionList {
  items: Transaction[]
  total: number
}

export interface TransactionFilters {
  accountId?: string
  categoryId?: string
  dateFrom?: string
  dateTo?: string
  q?: string
  /** true = só fora dos relatórios (transferência, investimento, a confirmar); false = só os que entram. */
  excludeFromReports?: boolean
  limit: number
  offset: number
}
