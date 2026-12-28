import { CalendarClock, ChartPie, Ellipsis, FileUp, ListChecks, PiggyBank, ReceiptText, Repeat, Tags, Target, WalletCards } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  short: string
  icon: LucideIcon
}

const MAIN: NavItem[] = [
  { to: '/', label: 'Visão geral', short: 'Geral', icon: ChartPie },
  { to: '/transacoes', label: 'Transações', short: 'Transações', icon: ReceiptText },
  { to: '/metas', label: 'Metas', short: 'Metas', icon: Target },
  { to: '/importar', label: 'Importar', short: 'Importar', icon: FileUp },
]

const MORE: NavItem[] = [
  { to: '/gastos-fixos', label: 'Gastos fixos', short: 'Fixos', icon: Repeat },
  { to: '/investimentos', label: 'Investimentos', short: 'Investir', icon: PiggyBank },
  { to: '/parcelas', label: 'Parcelas', short: 'Parcelas', icon: CalendarClock },
  { to: '/categorias', label: 'Categorias', short: 'Categorias', icon: Tags },
  { to: '/regras', label: 'Regras', short: 'Regras', icon: ListChecks },
  { to: '/contas', label: 'Contas', short: 'Contas', icon: WalletCards },
]

const itemClass = (active: boolean) =>
  cn(
    'inline-flex items-center font-medium transition-colors',
    'max-md:min-h-14 max-md:flex-col max-md:justify-center max-md:gap-1 max-md:text-[11px]',
    'md:min-h-11 md:rounded-full md:px-2.5 md:text-sm 2xl:px-4',
    active ? 'text-foreground md:bg-secondary max-md:text-bank-ink' : 'text-muted-foreground hover:text-foreground',
  )

function Item({ to, label, short, icon: Icon, onClick }: NavItem & { onClick: () => void }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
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
export function AppNav() {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const nav = useRef<HTMLElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()
  const insideMore = MORE.some((item) => item.to === pathname)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    // Clique ou foco fora da navegação fecham o painel.
    const onOutside = (event: Event) => {
      if (!nav.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  return (
    <nav
      ref={nav}
      aria-label="Principal"
      data-slot="navbar"
      className={cn(
        'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:grid max-md:grid-cols-5 max-md:border-t max-md:border-border max-md:bg-background max-md:pb-[env(safe-area-inset-bottom)]',
        'md:relative md:ml-2 md:flex md:flex-1 md:items-center lg:ml-4 xl:gap-1',
      )}
    >
      {MAIN.map((item) => (
        <Item key={item.to} {...item} onClick={close} />
      ))}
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
        {MORE.map((item) => (
          <Item key={item.to} {...item} onClick={close} />
        ))}
      </div>
    </nav>
  )
}
