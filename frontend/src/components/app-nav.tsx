import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

const LINKS = [
  { to: '/', label: 'Visão geral', end: true },
  { to: '/transacoes', label: 'Transações', end: false },
  { to: '/importar', label: 'Importar', end: false },
]

export function AppNav() {
  return (
    <nav aria-label="Principal" data-slot="navbar" className="flex flex-1 items-center gap-1 sm:ml-6">
      {LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium transition-colors',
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
