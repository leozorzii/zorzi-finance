import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router'
import { AppNav } from '@/components/app-nav'
import { AppRoutes } from '@/components/app-routes'
import { AppShell } from '@/components/app-shell'
import { AppSidebar } from '@/components/app-sidebar'
import { AccountMenu } from '@/components/auth/account-menu'
import { AuthGate } from '@/components/auth/auth-gate'
import { ModuleName, ModuleSwitcher } from '@/components/module-switcher'
import { SettingsLink } from '@/components/settings-link'
import { useModules } from '@/components/modules/use-modules'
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

/** Dentro do `AuthGate`: quais módulos aparecem depende de quem entrou. */
function SignedInApp() {
  const modules = useModules()
  return (
    <AppShell
      sidebar={<AppSidebar modules={modules} />}
      navbar={<AppNav modules={modules} />}
      switcher={<ModuleSwitcher modules={modules} />}
      moduleName={<ModuleName modules={modules} />}
      actions={
        <>
          <SettingsLink modules={modules} />
          <AccountMenu />
        </>
      }
    >
      <AppRoutes modules={modules} />
    </AppShell>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BankThemeProvider>
          {/* O roteador por fora: o `AuthGate` precisa saber em que módulo está. */}
          <BrowserRouter>
            <AuthGate>
              <SignedInApp />
            </AuthGate>
          </BrowserRouter>
        </BankThemeProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
