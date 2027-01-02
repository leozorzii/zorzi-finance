import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { APP_NAME } from '@/lib/app-identity'
import { moduleForPath, samePath, sectionForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

// Até `xl` a barra só tem ícones: o texto continua no link, mas fora de vista.
const itemClass = (active: boolean) =>
  cn(
    'flex h-10 shrink-0 items-center justify-center gap-3 rounded-xl text-sm font-medium transition-colors',
    'xl:justify-start xl:px-3',
    active ? 'text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  )
const textClass = 'max-xl:sr-only'

/**
 * As seções do módulo ativo. O marcador desliza até a atual quando a pessoa troca de seção; a
 * posição é medida no próprio link. Num endereço sem seção, some.
 */
function Sections({ module, nested }: { module: AppModule; nested: boolean }) {
  const { pathname } = useLocation()
  const current = sectionForPath(pathname, module)
  const list = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number | null>(null)
  useLayoutEffect(() => {
    const active = list.current?.querySelector<HTMLElement>('[aria-current]')
    setTop(active ? active.offsetTop : null)
  }, [current])

  return (
    <nav
      aria-label="Principal"
      // Debaixo de um módulo, o fundo (só ícones) ou o recuo com linha mostram a quem pertencem.
      className={cn(nested && 'mt-1 max-xl:rounded-xl max-xl:bg-background xl:ml-5 xl:border-l xl:border-border xl:pl-2')}
    >
      <div ref={list} className="relative">
        {top !== null && (
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-10 rounded-xl bg-secondary transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: `translateY(${top}px)` }}
          />
        )}
        <ul aria-label={module.label} className="flex flex-col gap-1">
          {module.sections.map((section) => {
            const { to, label, icon: Icon } = section
            const active = section === current
            return (
              // Sem `relative` no `li`: o `offsetTop` do link tem de ser medido a partir da lista.
              <li key={to} className="flex flex-col">
                <Link
                  to={to}
                  aria-label={label}
                  title={label}
                  aria-current={active ? (samePath(to, pathname) ? 'page' : 'true') : undefined}
                  className={cn(itemClass(active), 'relative')}
                >
                  <Icon aria-hidden className="size-5 shrink-0" />
                  <span className={textClass}>{label}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}

/**
 * Navegação do computador (de `md` para cima): os módulos e, abaixo do ativo, as seções dele. No
 * celular quem navega é a barra do rodapé (`AppNav`).
 */
export function AppSidebar({ modules = MODULES }: { modules?: AppModule[] }) {
  const { pathname } = useLocation()
  const active = moduleForPath(pathname, modules)

  return (
    <aside
      data-slot="sidebar"
      className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col gap-4 overflow-y-auto border-r border-border bg-card px-3 py-4 md:flex"
    >
      <span className="flex h-8 shrink-0 items-center whitespace-nowrap px-3 text-[17px] font-semibold tracking-[-0.02em] max-xl:hidden">
        {APP_NAME}
      </span>

      {modules.length < 2 ? (
        <Sections module={active} nested={false} />
      ) : (
        <ul aria-label="Módulos" className="flex flex-col gap-1">
          {modules.map(({ id, label, home, icon: Icon }) => (
            <li key={id} className="flex flex-col">
              <Link
                to={home}
                aria-label={label}
                title={label}
                aria-current={id === active.id ? 'true' : undefined}
                className={cn(itemClass(id === active.id), id === active.id && 'bg-muted font-semibold')}
              >
                <Icon aria-hidden className="size-5 shrink-0" />
                <span className={textClass}>{label}</span>
              </Link>
              {id === active.id && <Sections key={id} module={active} nested />}
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
