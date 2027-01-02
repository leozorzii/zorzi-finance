import type { DateBasis } from '@/types/dashboard'

// Tipos que espelham os schemas do backend (snake_case). Dinheiro é sempre string decimal.

export type Money = string

export type AccountType = 'checking' | 'credit_card'

export type Institution = 'nubank' | 'inter' | 'other'

export interface Account {
  id: string
  name: string
  type: AccountType
  closing_day: number | null
  due_day: number | null
  institution: Institution
  transaction_count: number
}

export interface AccountInput {
  name: string
  type: AccountType
  institution: Institution
  closing_day: number | null
  due_day: number | null
}

export interface AccountUpdate extends AccountInput {
  /** Refazer a data de caixa do que já foi importado quando os dias do cartão mudam. */
  recalculate_effective_dates: boolean
}

export interface AccountUpdated extends Account {
  recalculated: number
}

export interface Category {
  id: string
  name: string
  color: string | null
  kind: 'expense' | 'income' | 'transfer' | 'investment' | 'pending'
  /** Categoria que vem com o app: pode ser renomeada e recolorida, mas não excluída. */
  is_default: boolean
}

export interface CategoryInput {
  name: string
  color: string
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
  /** Regras ignoradas por estarem quebradas. */
  warnings: string[]
}

export interface ImportConfirm {
  import_id: string | null
  imported: number
  skipped_duplicates: number
  warnings: string[]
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
  total_in: Money
  total_out: Money
}

export interface TransactionFilters {
  /** Data usada no período e na ordem; sem ela, o backend usa a da compra. */
  basis?: DateBasis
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

export type RuleField = 'description' | 'bank_type' | 'amount'

export interface RuleCondition {
  field: RuleField
  op: string
  value: string
}

export interface Rule {
  id: string
  name: string
  conditions: RuleCondition[]
  category_id: string | null
  is_active: boolean
  /** default = veio com o app; edited = era do app e você mudou; user = criada por você. */
  origin: 'default' | 'edited' | 'user'
  /** Por que a regra está sendo ignorada, se estiver quebrada. */
  problem: string | null
}

export interface RuleInput {
  name: string
  conditions: RuleCondition[]
  category_id: string
}

export interface RuleTestResult {
  matched: number
  already_in_category: number | null
  samples: Pick<Transaction, 'id' | 'date' | 'description' | 'bank_type' | 'amount' | 'category_id'>[]
}

export interface RuleChangeChoice {
  transaction_id: string
  from_category_id: string | null
  to_category_id: string
}

export interface ProposedChange extends RuleChangeChoice {
  date: string
  description: string
  bank_type: string | null
  amount: Money
  /** null = nenhuma regra casou; vale a categoria de reserva (Outros ou Renda). */
  rule_name: string | null
  /** false = lançamento antigo: não se sabe se a categoria atual foi escolhida por você. */
  origin_known: boolean
}

export interface RuleRunPreview {
  changes: ProposedChange[]
  protected: number
  warnings: string[]
}

export interface RuleRun {
  id: string
  created_at: string
  changed: number
}

/* ---------- Parcelas futuras (GET /installments) ---------- */

export interface UpcomingInstallment {
  account_id: string
  account_name: string
  description: string
  category_name: string | null
  category_color: string | null
  installment_number: number
  total_installments: number
  amount: string
  due_date: string
  /** As datas importadas não deixam certo em que fatura cai. */
  ambiguous: boolean
}

export interface UpcomingMonth {
  /** "AAAA-MM" do vencimento */
  month: string
  total: string
  items: UpcomingInstallment[]
}

export interface Installments {
  total: string
  past_due_count: number
  months: UpcomingMonth[]
}

/* ---------- Pagamentos de fatura ---------- */

export interface PaymentSide {
  transaction_id: string
  account_name: string
  date: string
  amount: string
}

export interface PaymentSuggestion {
  payment: PaymentSide
  receipt: PaymentSide
  ambiguous: boolean
  bill_due_date: string
  bill_total: string | null
  is_partial: boolean
}

export interface BillPayments {
  suggestions: PaymentSuggestion[]
  links: { pair_id: string; payment: PaymentSide; receipt: PaymentSide }[]
  unmatched: PaymentSide[]
}

/* ---------- Metas ---------- */

export type GoalKind = 'category' | 'total' | 'saving'
export type GoalPeriod = 'week' | 'month'
export type GoalStatus = 'ok' | 'warning' | 'over' | 'pending' | 'reached'

export interface GoalProgress {
  start: string
  end: string
  target: Money
  actual: Money
  remaining: Money
  percent: string
  status: GoalStatus
  closed: boolean
}

export interface Goal {
  id: string
  kind: GoalKind
  period: GoalPeriod
  category: { id: string; name: string; color: string | null } | null
  ended: boolean
  current: GoalProgress | null
  history: GoalProgress[]
  /** Começo do período de hoje (dia 1 ou segunda-feira): é dali que vale uma edição sem data. */
  this_period: string
  versions: GoalVersion[]
}

export interface GoalVersion {
  starts_on: string
  /** null = a meta para de valer */
  amount: Money | null
}

export interface Goals {
  month: string
  goals: Goal[]
}

/** Na edição vão só `amount` e `starts_on`. */
export interface GoalInput {
  kind?: GoalKind
  period?: GoalPeriod
  category_id?: string
  amount: Money
  starts_on?: string
}

/* ---------- Plano anual (espelha backend/app/schemas/plan_import.py) ---------- */

export interface PlanLine {
  /** Número da linha na planilha; é a chave das escolhas. */
  row: number
  name: string
  group: string
  total: Money
}

/** Para onde vai o dinheiro. As quatro partes somam `total`. */
export interface PlanSplit {
  limits: Money
  saving: Money
  skipped: Money
  pending: Money
  total: Money
}

export interface PlanPreview {
  year: number
  lines: PlanLine[]
  months: (PlanSplit & { month: string })[]
  year_total: PlanSplit
  blocked_category_ids: string[]
  saving_blocked: boolean
}

/** Linha da planilha -> id da categoria, "saving" ou "skip". */
export type PlanChoices = Record<string, string>

export interface PlanImport {
  id: string
  filename: string
  year: number
  created_at: string
  goals: number
}

export type FixedStatus = 'expected' | 'overdue' | 'paid'

export interface LinkedTransaction {
  id: string
  description: string
  bank_type: string | null
  date: string
  amount: Money
  account_name: string
}

export interface FixedOccurrence {
  expense_id: string
  name: string
  category: { id: string; name: string; color: string | null }
  due_day: number
  due_date: string
  expected: Money
  status: FixedStatus
  ended: boolean
  payment: { paid_on: string; amount: Money; transaction: LinkedTransaction | null } | null
  suggestions: LinkedTransaction[]
}

export interface FixedExpenses {
  month: string
  closed: boolean
  expected_total: Money
  paid_total: Money
  open_total: Money
  items: FixedOccurrence[]
}

export interface FixedExpenseInput {
  name: string
  category_id: string
  amount: Money
  due_day: number
  starts_on?: string
}

export interface PaymentInput {
  amount?: Money
  paid_on?: string
}

/* ---------- Investimentos (espelha backend/app/schemas/investment.py) ---------- */

export type MovementKind = 'contribution' | 'redemption'

/** Sempre estimativa. `net` é o que cairia na conta num resgate hoje. */
export interface InvestmentTotals {
  principal: string
  gross: string
  earnings: string
  iof: string
  income_tax: string
  net: string
}

export interface InvestmentLot {
  date: string
  days: number
  principal: string
  gross: string
  iof: string
  income_tax: string
  income_tax_percent: string
  net: string
}

export interface InvestmentMovement {
  id: string
  kind: MovementKind
  date: string
  amount: string
  closes_all: boolean
  linked: boolean
  shortfall: string | null
}

export interface Investment extends InvestmentTotals {
  id: string
  name: string
  cdi_percent: string
  missing_rates: boolean
  lots: InvestmentLot[]
  movements: InvestmentMovement[]
}

export interface PendingMovement {
  transaction_id: string
  kind: MovementKind
  date: string
  amount: string
  bank_type: string
  account_name: string
}

export interface Investments {
  totals: InvestmentTotals
  items: Investment[]
  pending: PendingMovement[]
  rates: { last_date: string | null; annual_rate: string | null; annual_rate_date: string | null }
}

export interface InvestmentInput {
  name: string
  cdi_percent: string
}

export interface MovementInput {
  kind: MovementKind
  transaction_id?: string
  date?: string
  amount?: string
  closes_all?: boolean
}

export interface RatesRefresh {
  status: 'updated' | 'unavailable' | 'disabled'
  message: string | null
  last_date: string | null
}
