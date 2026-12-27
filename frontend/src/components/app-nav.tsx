import { CalendarClock, ChartPie, FileUp, ListChecks, ReceiptText, WalletCards } from 'lucide-react'
import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

const LINKS = [
  { to: '/', label: 'Visão geral', short: 'Geral', icon: ChartPie, end: true },
  { to: '/transacoes', label: 'Transações', short: 'Transações', icon: ReceiptText, end: false },
  { to: '/parcelas', label: 'Parcelas', short: 'Parcelas', icon: CalendarClock, end: false },
  { to: '/importar', label: 'Importar', short: 'Importar', icon: FileUp, end: false },
  { to: '/regras', label: 'Regras', short: 'Regras', icon: ListChecks, end: false },
  { to: '/contas', label: 'Contas', short: 'Contas', icon: WalletCards, end: false },
]

/**
 * No computador, os links ficam na barra do topo. No celular a mesma lista vira uma barra fixa no
 * rodapé, ao alcance do polegar: é só CSS, então há uma navegação só para o leitor de tela.
 */
export function AppNav() {
  return (
    <nav
      aria-label="Principal"
      data-slot="navbar"
      className={cn(
        'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:grid max-md:grid-cols-6 max-md:border-t max-md:border-border max-md:bg-background max-md:pb-[env(safe-area-inset-bottom)]',
        'md:ml-2 md:flex md:flex-1 md:items-center lg:ml-6 lg:gap-1',
      )}
    >
      {LINKS.map(({ to, label, short, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          aria-label={label}
          className={({ isActive }) =>
            cn(
              'inline-flex items-center font-medium transition-colors',
              'max-md:min-h-14 max-md:flex-col max-md:justify-center max-md:gap-1 max-md:text-[11px]',
              'md:min-h-11 md:rounded-full md:px-2.5 md:text-sm lg:px-4',
              isActive ? 'text-foreground md:bg-secondary max-md:text-bank-ink' : 'text-muted-foreground hover:text-foreground',
            )
          }
        >
          <Icon aria-hidden className="size-5 md:hidden" />
          <span className="md:hidden">{short}</span>
          <span className="max-md:hidden">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
