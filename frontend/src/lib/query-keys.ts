import type { QueryClient } from '@tanstack/react-query'
import type { PlanChoices, TransactionFilters } from '@/types/api'
import type { Bank } from '@/types/bank'
import type { DateBasis } from '@/types/dashboard'

/** Chaves do TanStack Query num só lugar: invalidar `['transactions']` pega todas as listas. */
export const queryKeys = {
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
  goalsAll: ['goals'] as const,
  goals: (month: string | null) => ['goals', month] as const,
  planImports: ['plan-imports'] as const,
  planPreviewAll: ['plan-preview'] as const,
  /** `fileId` muda a cada arquivo escolhido: a prévia de um nunca aparece no outro. */
  planPreview: (fileId: number, choices: PlanChoices) => ['plan-preview', fileId, choices] as const,
  fixedExpensesAll: ['fixed-expenses'] as const,
  fixedExpenses: (month: string | null) => ['fixed-expenses', month] as const,
  investmentsAll: ['investments'] as const,
  investments: ['investments', 'list'] as const,
  cdiRates: ['investments', 'rates'] as const,
  imports: ['imports'] as const,
  installments: ['installments'] as const,
  billPayments: ['bill-payments'] as const,
  rules: ['rules'] as const,
  ruleRuns: ['rule-runs'] as const,
  ruleRunPreview: ['rule-runs', 'preview'] as const,
  trainingStartData: ['training', 'start-data'] as const,
  trainingTemplates: ['training', 'templates'] as const,
  trainingExercises: ['training', 'exercises'] as const,
  trainingSchedule: ['training', 'schedule'] as const,
  /** Histórico, treino aberto e histórico por exercício: invalidar pega os três. */
  trainingHistory: ['training', 'history'] as const,
  transactionsAll: ['transactions'] as const,
  transactions: (filters: TransactionFilters) => ['transactions', filters] as const,
  dashboardAll: ['dashboard'] as const,
  dashboard: (bank: Bank, month: string | null, basis: DateBasis) => ['dashboard', bank, month, basis] as const,
}

/** Chame depois de criar, renomear, recolorir ou excluir uma categoria. */
export function invalidateCategoryData(client: QueryClient): void {
  // Nome e cor aparecem em tudo o que é calculado a partir dos lançamentos, nas regras e nas prévias.
  invalidateTransactionData(client)
  for (const queryKey of [queryKeys.categories, queryKeys.rules, queryKeys.planPreviewAll]) {
    void client.invalidateQueries({ queryKey })
  }
}

/**
 * Chame depois de qualquer mudança em lançamentos (importar, desfazer, trocar categoria, mudar os
 * dias do cartão, reaplicar regras): tudo o que é calculado a partir deles precisa ser relido.
 */
export function invalidateTransactionData(client: QueryClient): void {
  for (const queryKey of [
    queryKeys.transactionsAll,
    queryKeys.dashboardAll,
    queryKeys.goalsAll,
    queryKeys.fixedExpensesAll,
    queryKeys.imports,
    queryKeys.investmentsAll,
    queryKeys.installments,
    queryKeys.billPayments,
    queryKeys.accounts, // quantidade de lançamentos por conta
    queryKeys.ruleRuns,
  ]) {
    void client.invalidateQueries({ queryKey })
  }
}
