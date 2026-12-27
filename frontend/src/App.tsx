import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppNav } from '@/components/app-nav'
import { AppShell } from '@/components/app-shell'
import { AccountsPage } from '@/pages/accounts-page'
import { BillPaymentsPage } from '@/pages/bill-payments-page'
import { DashboardPage } from '@/pages/dashboard-page'
import { FixedExpensesPage } from '@/pages/fixed-expenses-page'
import { GoalsPage } from '@/pages/goals-page'
import { ImportPage } from '@/pages/import-page'
import { InstallmentsPage } from '@/pages/installments-page'
import { InvestmentsPage } from '@/pages/investments-page'
import { RulesPage } from '@/pages/rules-page'
import { TransactionsPage } from '@/pages/transactions-page'
import { BankThemeProvider } from '@/theme/bank-theme-provider'
import { ThemeProvider } from '@/theme/theme-provider'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BankThemeProvider>
          <BrowserRouter>
            <AppShell navbar={<AppNav />}>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/importar" element={<ImportPage />} />
                <Route path="/transacoes" element={<TransactionsPage />} />
                <Route path="/faturas" element={<BillPaymentsPage />} />
                <Route path="/metas" element={<GoalsPage />} />
                <Route path="/gastos-fixos" element={<FixedExpensesPage />} />
                <Route path="/investimentos" element={<InvestmentsPage />} />
                <Route path="/parcelas" element={<InstallmentsPage />} />
                <Route path="/regras" element={<RulesPage />} />
                <Route path="/contas" element={<AccountsPage />} />
              </Routes>
            </AppShell>
          </BrowserRouter>
        </BankThemeProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
