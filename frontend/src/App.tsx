import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppNav } from '@/components/app-nav'
import { AppShell } from '@/components/app-shell'
import { AccountMenu } from '@/components/auth/account-menu'
import { AuthGate } from '@/components/auth/auth-gate'
import { ApiError } from '@/lib/api'
import { AccountsPage } from '@/pages/accounts-page'
import { BillPaymentsPage } from '@/pages/bill-payments-page'
import { CategoriesPage } from '@/pages/categories-page'
import { DashboardPage } from '@/pages/dashboard-page'
import { FixedExpensesPage } from '@/pages/fixed-expenses-page'
import { GoalsPage } from '@/pages/goals-page'
import { ImportPage } from '@/pages/import-page'
import { InstallmentsPage } from '@/pages/installments-page'
import { InvestmentsPage } from '@/pages/investments-page'
import { PasswordPage } from '@/pages/password-page'
import { RulesPage } from '@/pages/rules-page'
import { TransactionsPage } from '@/pages/transactions-page'
import { BankThemeProvider } from '@/theme/bank-theme-provider'
import { ThemeProvider } from '@/theme/theme-provider'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Sem sessão não adianta repetir: o app já está voltando para o login.
      retry: (failures, error) => failures < 1 && !(error instanceof ApiError && error.status === 401),
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BankThemeProvider>
          <AuthGate>
            <BrowserRouter>
              <AppShell navbar={<AppNav />} actions={<AccountMenu />}>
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
              </AppShell>
            </BrowserRouter>
          </AuthGate>
        </BankThemeProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
