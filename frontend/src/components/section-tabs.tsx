import { Link, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { moduleForPath, samePath, sectionForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

/** Abas das páginas de uma seção, no alto da tela. Seção de uma página só não tem abas. */
export function SectionTabs({ modules = MODULES }: { modules?: AppModule[] }) {
  const { pathname } = useLocation()
  const section = sectionForPath(pathname, moduleForPath(pathname, modules))
  if (!section?.tabs) return null

  return (
    <nav aria-label={`Páginas de ${section.label}`} className="mb-5 flex gap-1 overflow-x-auto border-b border-border">
      {section.tabs.map(({ to, label }) => {
        const active = samePath(to, pathname)
        return (
          <Link
            key={to}
            to={to}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors',
              // Por dentro: a barra rola de lado e cortaria o contorno de foco.
              'focus-visible:-outline-offset-2',
              active
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
