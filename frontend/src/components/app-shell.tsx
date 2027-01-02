import type { ReactNode } from 'react'
import { APP_NAME } from '@/lib/app-identity'
import { ThemeToggle } from './theme-toggle'

/**
 * Casca das páginas. No computador a navegação é a barra lateral (`sidebar`), de ícones a partir de
 * `md` e com rótulos a partir de `xl`; no celular é a barra do rodapé (`navbar`), então o conteúdo
 * deixa espaço embaixo. As duas ficam fora do cabeçalho: o `backdrop-filter` dele as prenderia.
 */
export function AppShell({
  children,
  sidebar,
  navbar,
  switcher,
  moduleName,
  actions,
}: {
  children: ReactNode
  sidebar?: ReactNode
  navbar?: ReactNode
  switcher?: ReactNode
  moduleName?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="min-h-dvh">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Pular para o conteúdo
      </a>
      {sidebar}
      <div className="md:pl-[var(--sidebar-w)]">
        <header className="sticky top-0 z-40 border-b border-border bg-background md:bg-background/85 md:backdrop-blur-md">
          <div className="mx-auto flex h-[var(--navbar-h)] max-w-[1440px] items-center justify-between gap-2 px-3 min-[420px]:gap-4 min-[420px]:px-4 sm:px-6 lg:px-8">
            {/* A partir de `xl` o nome fica na barra lateral; antes disso, aqui. Para caber a partir de 375 px, os
                espaços encolhem no celular estreito; só abaixo disso o nome fica apenas para leitor de tela. */}
            <div className="flex min-w-0 items-center gap-1.5 min-[420px]:gap-2">
              <span className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.02em] max-[419px]:text-sm max-[374px]:sr-only xl:hidden">{APP_NAME}</span>
              {moduleName}
              {switcher && <div className="md:hidden">{switcher}</div>}
            </div>
            <div className="flex items-center gap-1 min-[420px]:gap-2">
              {actions}
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main id="conteudo" className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-6 md:pb-16 sm:px-6 sm:pt-8 lg:px-8">
          {children}
        </main>
      </div>
      {navbar}
    </div>
  )
}
