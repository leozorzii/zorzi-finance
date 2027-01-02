import { ChevronDown } from 'lucide-react'
import { useCallback, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { useDismiss } from '@/hooks/use-dismiss'
import { moduleForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

/**
 * Troca de módulo no celular: um botão no topo, com o nome do módulo ativo, que abre uma folha logo
 * acima da barra do rodapé. Com um módulo só não há o que escolher, então não aparece.
 */
export function ModuleSwitcher({ modules = MODULES }: { modules?: AppModule[] }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const container = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, container, button)

  if (modules.length < 2) return null
  const active = moduleForPath(pathname, modules)

  return (
    <div ref={container} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={`Módulo: ${active.label}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 min-[420px]:px-3 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        {active.label}
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <ul
        id={listId}
        aria-label="Módulos"
        className={cn(
          // Acima do rodapé (3,5rem + a borda), sem cobri-lo: o cabeçalho fica abaixo dele na pilha.
          'fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-50 flex-col gap-1 rounded-t-3xl border border-border bg-popover p-3 shadow-[0_-8px_32px_rgb(0_0_0/0.18)]',
          open ? 'flex' : 'hidden',
        )}
      >
        {open &&
          modules.map((module) => (
            <li key={module.id}>
              <Link
                to={module.home}
                onClick={close}
                aria-current={module.id === active.id ? 'true' : undefined}
                className={cn(
                  'flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium',
                  module.id === active.id ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <module.icon aria-hidden className="size-5" />
                {module.label}
              </Link>
            </li>
          ))}
      </ul>
    </div>
  )
}

/** De `md` a `xl` a barra lateral só tem ícones: o nome do módulo aberto fica no topo. */
export function ModuleName({ modules }: { modules: AppModule[] }) {
  const { pathname } = useLocation()
  if (modules.length < 2) return null
  return (
    <span className="hidden text-sm font-medium text-muted-foreground md:inline xl:hidden">
      {moduleForPath(pathname, modules).label}
    </span>
  )
}
