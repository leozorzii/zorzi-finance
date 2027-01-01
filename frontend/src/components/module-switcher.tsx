import { ChevronDown } from 'lucide-react'
import { useCallback, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { MODULES } from '@/components/modules/registry'
import { useDismiss } from '@/hooks/use-dismiss'
import { moduleForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

/**
 * Troca de módulo, no topo. É um botão com o nome do módulo ativo, que cabe no celular mesmo com
 * vários módulos. Com um módulo só não há o que escolher, então não aparece.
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
        className="inline-flex min-h-11 md:max-2xl:min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        {active.label}
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <ul
        id={listId}
        aria-label="Módulos"
        className={cn(
          'absolute left-0 top-full z-50 mt-2 w-44 flex-col rounded-2xl border border-border bg-popover p-2 shadow-lg',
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
                  'flex min-h-11 items-center rounded-full px-3 text-sm font-medium',
                  module.id === active.id ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {module.label}
              </Link>
            </li>
          ))}
      </ul>
    </div>
  )
}
