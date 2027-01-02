import { Link, useLocation } from 'react-router'
import { moduleForPath, sectionForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'
import { cn } from '@/lib/utils'

/** A engrenagem do topo: os ajustes do módulo aberto. Módulo sem ajustes não a mostra. */
export function SettingsLink({ modules }: { modules: AppModule[] }) {
  const { pathname } = useLocation()
  const module = moduleForPath(pathname, modules)
  const { settings } = module
  if (!settings) return null
  const active = sectionForPath(pathname, module) === settings
  const Icon = settings.icon
  return (
    <Link
      to={settings.to}
      aria-label={settings.label}
      title={settings.label}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'grid size-11 place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-muted',
        active ? 'border-2 border-foreground bg-secondary' : 'bg-card',
      )}
    >
      <Icon className="size-[18px]" aria-hidden="true" />
    </Link>
  )
}
