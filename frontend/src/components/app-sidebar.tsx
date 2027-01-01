import { useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { APP_NAME } from '@/lib/app-identity'
import { moduleForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

// Até `xl` a barra só tem ícones: o texto continua no link, mas fora de vista.
const itemClass = (active: boolean) =>
  cn(
    'relative flex h-10 shrink-0 items-center justify-center gap-3 rounded-xl text-sm font-medium transition-colors',
    'xl:justify-start xl:px-3',
    active ? 'text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  )
const textClass = 'max-xl:sr-only'

/**
 * Marca a página atual e desliza até ela quando a pessoa troca de página. A posição é medida no
 * próprio link, porque os títulos dos grupos ficam no meio. Sem página do menu (`/senha`), some.
 */
function useMarker(pathname: string) {
  const nav = useRef<HTMLElement>(null)
  const [top, setTop] = useState<number | null>(null)
  useLayoutEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
    setTop(active ? active.offsetTop : null)
  }, [pathname])
  return { nav, top }
}

/**
 * Navegação do computador (de `md` para cima): os módulos no alto e, abaixo, as páginas do módulo
 * ativo em grupos. No celular quem navega é a barra do rodapé (`AppNav`).
 */
export function AppSidebar({ modules = MODULES }: { modules?: AppModule[] }) {
  const { pathname } = useLocation()
  const active = moduleForPath(pathname, modules)
  const { nav, top } = useMarker(pathname)

  return (
    <aside
      data-slot="sidebar"
      className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col gap-4 overflow-y-auto border-r border-border bg-card px-3 py-4 md:flex"
    >
      <span className="flex h-8 shrink-0 items-center whitespace-nowrap px-3 text-[17px] font-semibold tracking-[-0.02em] max-xl:hidden">
        {APP_NAME}
      </span>

      {modules.length > 1 && (
        <ul aria-label="Módulos" className="flex flex-col gap-1 border-b border-border pb-3">
          {modules.map(({ id, label, home, icon: Icon }) => (
            <li key={id} className="flex flex-col">
              <Link
                to={home}
                aria-label={label}
                title={label}
                aria-current={id === active.id ? 'true' : undefined}
                className={cn(itemClass(id === active.id), id === active.id && 'bg-secondary')}
              >
                <Icon aria-hidden className="size-5 shrink-0" />
                <span className={textClass}>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <nav ref={nav} aria-label="Principal" className="relative flex flex-col gap-3">
        {top !== null && (
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-10 rounded-xl bg-secondary transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: `translateY(${top}px)` }}
          />
        )}
        {active.groups.map((group, index) => (
          <div key={group.label}>
            {/* Com um grupo só, o título repetiria o nome do módulo. */}
            {active.groups.length > 1 && (
              // Mesma altura com e sem rótulos, para o marcador não sair do lugar ao redimensionar.
              <div aria-hidden className="flex h-7 items-center px-3 max-xl:px-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground max-xl:hidden">
                  {group.label}
                </span>
                {/* No 1º grupo a linha dos módulos já separa. */}
                <span className={cn('w-full border-t border-border xl:hidden', index === 0 && 'invisible')} />
              </div>
            )}
            <ul aria-label={group.label} className="flex flex-col gap-1">
              {group.items.map(({ to, label, icon: Icon }) => (
                // Sem `relative` aqui: o `offsetTop` do link tem de ser medido a partir do `nav`.
                <li key={to} className="flex flex-col">
                  <NavLink
                    to={to}
                    end={to === active.home}
                    aria-label={label}
                    title={label}
                    className={({ isActive }) => itemClass(isActive)}
                  >
                    <Icon aria-hidden className="size-5 shrink-0" />
                    <span className={textClass}>{label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  )
}
