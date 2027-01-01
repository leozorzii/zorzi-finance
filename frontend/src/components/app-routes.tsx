import { lazy, Suspense } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import { StateMessage } from '@/components/field'
import { PageErrorBoundary } from '@/components/page-error-boundary'

// Cada página é um pedaço à parte, baixado na primeira visita.
const AccountsPage = lazy(() => import('@/pages/accounts-page').then((m) => ({ default: m.AccountsPage })))
const BillPaymentsPage = lazy(() => import('@/pages/bill-payments-page').then((m) => ({ default: m.BillPaymentsPage })))
const CategoriesPage = lazy(() => import('@/pages/categories-page').then((m) => ({ default: m.CategoriesPage })))
const DashboardPage = lazy(() => import('@/pages/dashboard-page').then((m) => ({ default: m.DashboardPage })))
const FixedExpensesPage = lazy(() => import('@/pages/fixed-expenses-page').then((m) => ({ default: m.FixedExpensesPage })))
const GoalsPage = lazy(() => import('@/pages/goals-page').then((m) => ({ default: m.GoalsPage })))
const ImportPage = lazy(() => import('@/pages/import-page').then((m) => ({ default: m.ImportPage })))
const InstallmentsPage = lazy(() => import('@/pages/installments-page').then((m) => ({ default: m.InstallmentsPage })))
const InvestmentsPage = lazy(() => import('@/pages/investments-page').then((m) => ({ default: m.InvestmentsPage })))
const PasswordPage = lazy(() => import('@/pages/password-page').then((m) => ({ default: m.PasswordPage })))
const RulesPage = lazy(() => import('@/pages/rules-page').then((m) => ({ default: m.RulesPage })))
const TransactionsPage = lazy(() => import('@/pages/transactions-page').then((m) => ({ default: m.TransactionsPage })))

// Recarregar, e não só redesenhar: um pedaço que falhou ao baixar fica guardado como falha pelo
// `lazy`, e um dado que quebrou a tela continuaria no cache.
const reloadApp = () => window.location.reload()

export function AppRoutes({ reload = reloadApp }: { reload?: () => void }) {
  const { pathname } = useLocation()
  return (
    // A `key` zera o erro ao trocar de página.
    <PageErrorBoundary key={pathname} onRetry={reload}>
      <Suspense fallback={<StateMessage>Carregando…</StateMessage>}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/importar" element={<ImportPage />} />
          <Route path="/transacoes" element={<TransactionsPage />} />
          <Route path="/faturas" element={<BillPaymentsPage />} />
          <Route path="/metas" element={<GoalsPage />} />
          <Route path="/gastos-fixos" element={<FixedExpensesPage />} />
          <Route path="/investimentos" element={<InvestmentsPage />} />
          <Route path="/parcelas" element={<InstallmentsPage />} />
          <Route path="/categorias" element={<CategoriesPage />} />
          <Route path="/regras" element={<RulesPage />} />
          <Route path="/contas" element={<AccountsPage />} />
          <Route path="/senha" element={<PasswordPage />} />
        </Routes>
      </Suspense>
    </PageErrorBoundary>
  )
}
