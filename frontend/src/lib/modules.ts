import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

export interface NavItem {
  to: string
  label: string
  /** Rótulo da barra do rodapé, no celular. */
  short: string
  icon: LucideIcon
}

export interface AppModule {
  id: string
  label: string
  /** Página que abre ao escolher o módulo. */
  home: string
  /** Começo de todos os endereços do módulo. `null`: fica com o que sobrar (Finanças). */
  prefix: string | null
  /** Páginas sempre à vista. */
  main: NavItem[]
  /** Páginas atrás de "Mais" em telas estreitas. */
  more: NavItem[]
  /** As rotas do módulo. Cada página entra com `lazy`. */
  Routes: ComponentType
}

/** O módulo ativo sai do endereço, então link direto, voltar e recarregar funcionam sozinhos. */
export function moduleForPath(pathname: string, modules: AppModule[]): AppModule {
  const owner = modules.find(
    ({ prefix }) => prefix !== null && (pathname === prefix || pathname.startsWith(`${prefix}/`)),
  )
  return owner ?? modules.find((module) => module.prefix === null) ?? modules[0]
}
