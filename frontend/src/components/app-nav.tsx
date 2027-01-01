import { Ellipsis } from 'lucide-react'
import { useCallback, useId, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { useDismiss } from '@/hooks/use-dismiss'
import { moduleForPath } from '@/lib/modules'
import type { AppModule, NavItem } from '@/lib/modules'
import { cn } from '@/lib/utils'

const itemClass = (active: boolean) =>
  cn(
    'inline-flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
    active ? 'text-bank-ink' : 'text-muted-foreground hover:text-foreground',
  )

function Item({ to, label, short, icon: Icon, end, onClick }: NavItem & { end: boolean; onClick: () => void }) {
  return (
    <NavLink
      to={to}
      end={end}
      aria-label={label}
      onClick={onClick}
      className={({ isActive }) => itemClass(isActive)}
    >
      <Icon aria-hidden className="size-5" />
      <span>{short}</span>
    </NavLink>
  )
}

/**
 * Navegação do celular: barra fixa no rodapé, ao alcance do polegar; o que não cabe fica atrás de
 * "Mais". A partir de `md` quem navega é a barra lateral (`AppSidebar`), e esta some.
 */
export function AppNav({ modules = MODULES }: { modules?: AppModule[] }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const nav = useRef<HTMLElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()
  const { home, main, more } = moduleForPath(pathname, modules)
  const insideMore = more.some((item) => item.to === pathname)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, nav, button)

  return (
    <nav
      ref={nav}
      aria-label="Principal"
      data-slot="navbar"
      className="fixed inset-x-0 bottom-0 z-50 grid auto-cols-fr grid-flow-col border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {main.map((item) => (
        <Item key={item.to} {...item} end={item.to === home} onClick={close} />
      ))}
      {more.length > 0 && (
        <>
          <button
            ref={button}
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className={cn(itemClass(insideMore), 'cursor-pointer')}
          >
            <Ellipsis aria-hidden className="size-5" />
            <span>Mais</span>
          </button>
          <div
            id={panelId}
            className={cn(
              'absolute bottom-full right-2 mb-2 w-48 flex-col rounded-2xl border border-border bg-popover p-2 shadow-lg',
              open ? 'flex' : 'hidden',
            )}
          >
            {more.map((item) => (
              <Item key={item.to} {...item} end={item.to === home} onClick={close} />
            ))}
          </div>
        </>
      )}
    </nav>
  )
}
