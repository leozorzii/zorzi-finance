import type { ReactNode } from 'react'
import { APP_NAME } from '@/lib/app-identity'
import { ThemeToggle } from './theme-toggle'

/**
 * Casca das páginas: marca, navegação e tema. No celular a navegação vai para o rodapé (ver
 * `AppNav`), então o conteúdo deixa espaço embaixo. O desfoque do topo só existe a partir de `md`
 * porque `backdrop-filter` prenderia a barra do rodapé dentro do cabeçalho.
 */
export function AppShell({
  children,
  navbar,
  switcher,
  actions,
}: {
  children: ReactNode
  navbar?: ReactNode
  switcher?: ReactNode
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
      <header className="sticky top-0 z-40 border-b border-border bg-background md:bg-background/85 md:backdrop-blur-md">
        <div className="mx-auto flex h-[var(--navbar-h)] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            {/* Com o seletor ao lado, o nome sai de vista nas larguras médias para os links não quebrarem. */}
            <span className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.02em] md:max-2xl:not-last:sr-only">
              {APP_NAME}
            </span>
            {switcher}
          </div>
          {navbar ?? <nav aria-label="Principal" data-slot="navbar" className="flex-1" />}
          <div className="flex items-center gap-2">
            {actions}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-6 md:pb-16 sm:px-6 sm:pt-8 lg:px-8">
        {children}
      </main>
    </div>
  )
}
