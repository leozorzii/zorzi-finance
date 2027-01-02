import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

/** Uma página dentro de uma seção: aparece como aba no alto da tela. */
export interface NavTab {
  to: string
  label: string
}

/** Um item do menu (barra lateral e rodapé do celular). */
export interface NavSection {
  /** Página que abre ao escolher a seção. */
  to: string
  label: string
  /** Rótulo da barra do rodapé, no celular. */
  short: string
  icon: LucideIcon
  /** Páginas da seção, quando há mais de uma. A primeira é a própria `to`. */
  tabs?: NavTab[]
  /** Páginas da seção sem aba (abrem por um botão): a seção continua marcada nelas. */
  also?: string[]
}

export interface AppModule {
  id: string
  label: string
  /** Ícone do módulo na barra lateral e na folha de módulos. */
  icon: LucideIcon
  /** Página que abre ao escolher o módulo. */
  home: string
  /** Começo de todos os endereços do módulo. `null`: fica com o que sobrar (Finanças). */
  prefix: string | null
  /** No máximo cinco, para caberem no rodapé do celular. */
  sections: NavSection[]
  /** Ajustes do módulo: fora do menu, abre pela engrenagem do topo. */
  settings?: NavSection
  /** As rotas do módulo. Cada página entra com `lazy`. */
  Routes: ComponentType
}

/** O endereço é `prefix` ou está dentro dele, por trechos inteiros e sem diferenciar maiúsculas, como o roteador. */
export function isUnder(pathname: string, prefix: string): boolean {
  const path = pathname.toLowerCase()
  const start = prefix.toLowerCase()
  return path === start || path.startsWith(`${start}/`)
}

/** O módulo ativo sai do endereço, então link direto, voltar e recarregar funcionam sozinhos. */
export function moduleForPath(pathname: string, modules: AppModule[]): AppModule {
  const owner = modules.find(({ prefix }) => prefix !== null && isUnder(pathname, prefix))
  return owner ?? modules.find((module) => module.prefix === null) ?? modules[0]
}

/** Como o roteador, que ignora maiúsculas e a barra no fim. */
export function samePath(a: string, b: string): boolean {
  const clean = (path: string) => path.toLowerCase().replace(/(?<=.)\/+$/, '')
  return clean(a) === clean(b)
}

/** A seção do endereço, seja ele a página dela ou uma das abas. Endereço desconhecido: nenhuma. */
export function sectionForPath(pathname: string, module: AppModule): NavSection | undefined {
  const sections = module.settings ? [...module.sections, module.settings] : module.sections
  return sections.find(
    ({ to, tabs, also }) =>
      samePath(to, pathname) ||
      tabs?.some((tab) => samePath(tab.to, pathname)) ||
      also?.some((path) => samePath(path, pathname)),
  )
}
