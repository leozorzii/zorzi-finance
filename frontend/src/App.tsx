import { AppShell } from '@/components/app-shell'
import { DashboardPage } from '@/pages/dashboard-page'
import { BankThemeProvider } from '@/theme/bank-theme-provider'
import { ThemeProvider } from '@/theme/theme-provider'

export default function App() {
  return (
    <ThemeProvider>
      <BankThemeProvider>
        <AppShell>
          <DashboardPage />
        </AppShell>
      </BankThemeProvider>
    </ThemeProvider>
  )
}
