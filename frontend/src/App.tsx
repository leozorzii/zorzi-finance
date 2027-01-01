import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router'
import { AppNav } from '@/components/app-nav'
import { AppRoutes } from '@/components/app-routes'
import { AppShell } from '@/components/app-shell'
import { AppSidebar } from '@/components/app-sidebar'
import { AccountMenu } from '@/components/auth/account-menu'
import { AuthGate } from '@/components/auth/auth-gate'
import { ModuleSwitcher } from '@/components/module-switcher'
import { ApiError } from '@/lib/api'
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
          {/* O roteador por fora: o `AuthGate` precisa saber em que módulo está. */}
          <BrowserRouter>
            <AuthGate>
              <AppShell sidebar={<AppSidebar />} navbar={<AppNav />} switcher={<ModuleSwitcher />} actions={<AccountMenu />}>
                <AppRoutes />
              </AppShell>
            </AuthGate>
          </BrowserRouter>
        </BankThemeProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
