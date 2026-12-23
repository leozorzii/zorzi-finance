import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

const LINKS = [
  { to: '/', label: 'Visão geral', end: true },
  { to: '/transacoes', label: 'Transações', end: false },
  { to: '/contas', label: 'Contas', end: false },
  { to: '/regras', label: 'Regras', end: false },
  { to: '/importar', label: 'Importar', end: false },
]

export function AppNav() {
  return (
    <nav aria-label="Principal" data-slot="navbar" className="order-last flex basis-full flex-wrap items-center justify-center gap-0.5 pb-2 md:order-none md:ml-4 md:flex-1 md:justify-start md:pb-0">
      {LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-11 items-center rounded-full px-2 text-xs sm:px-3 sm:text-sm font-medium transition-colors',
              isActive ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
            )
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  )
}
