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
    'inline-flex items-center font-medium transition-colors',
    'max-md:min-h-14 max-md:flex-col max-md:justify-center max-md:gap-1 max-md:text-[11px]',
    'md:min-h-11 md:rounded-full md:px-2.5 md:text-sm 2xl:px-4',
    active ? 'text-foreground md:bg-secondary max-md:text-bank-ink' : 'text-muted-foreground hover:text-foreground',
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
      <Icon aria-hidden className="size-5 md:hidden" />
      <span className="md:hidden">{short}</span>
      <span className="max-md:hidden">{label}</span>
    </NavLink>
  )
}

/**
 * No computador, os links ficam na barra do topo; no celular, numa barra fixa no rodapé, ao alcance
 * do polegar. Como não cabem todos em telas estreitas, os demais ficam atrás de "Mais" (abaixo
 * de `xl`). É a mesma lista de links em qualquer tela: o CSS decide se o grupo aparece solto
 * (`xl:contents`) ou como um painel que abre e fecha.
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
      className={cn(
        'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:grid max-md:auto-cols-fr max-md:grid-flow-col max-md:border-t max-md:border-border max-md:bg-background max-md:pb-[env(safe-area-inset-bottom)]',
        'md:relative md:ml-2 md:flex md:flex-1 md:items-center lg:ml-4 xl:gap-1',
      )}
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
            className={cn(itemClass(insideMore), 'cursor-pointer xl:hidden md:gap-1')}
          >
            <Ellipsis aria-hidden className="size-5 md:size-4" />
            <span>Mais</span>
          </button>
          <div
            id={panelId}
            className={cn(
              'xl:contents',
              'max-xl:absolute max-xl:right-2 max-xl:w-48 max-xl:flex-col max-xl:rounded-2xl max-xl:border max-xl:border-border max-xl:bg-popover max-xl:p-2 max-xl:shadow-lg',
              'max-md:bottom-full max-md:mb-2 md:max-xl:left-auto md:max-xl:top-full md:max-xl:z-50 md:max-xl:mt-2',
              open ? 'max-xl:flex' : 'max-xl:hidden',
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
