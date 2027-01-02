import { Link, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { moduleForPath, samePath, sectionForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

/**
 * Navegação do celular: barra fixa no rodapé, ao alcance do polegar, com as seções do módulo ativo.
 * A partir de `md` quem navega é a barra lateral (`AppSidebar`), e esta some.
 */
export function AppNav({ modules = MODULES }: { modules?: AppModule[] }) {
  const { pathname } = useLocation()
  const module = moduleForPath(pathname, modules)
  const current = sectionForPath(pathname, module)

  return (
    <nav
      aria-label="Principal"
      data-slot="navbar"
      className="fixed inset-x-0 bottom-0 z-50 grid auto-cols-fr grid-flow-col border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {module.sections.map((section) => {
        const { to, label, short, icon: Icon } = section
        const active = section === current
        return (
          <Link
            key={to}
            to={to}
            aria-label={label}
            // Numa aba da seção, ela continua marcada, mas a página atual é a da aba.
            aria-current={active ? (samePath(to, pathname) ? 'page' : 'true') : undefined}
            className={cn(
              'relative inline-flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
              // A atual não depende só da cor: tem um traço em cima e o texto em negrito.
              active
                ? 'font-semibold text-bank-ink before:absolute before:left-1/2 before:w-10 before:-translate-x-1/2 before:top-0 before:h-[3px] before:rounded-b-full before:bg-current'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon aria-hidden className="size-5" />
            <span>{short}</span>
          </Link>
        )
      })}
    </nav>
  )
}
