import type { ReactNode } from 'react'
import { ThemeToggle } from './theme-toggle'

/**
 * Casca das páginas. A faixa do topo (altura em --navbar-h) é o espaço reservado para a
 * navbar: quando ela existir, passe-a em `navbar`. Até lá ficam só a marca e o tema.
 */
export function AppShell({ children, navbar }: { children: ReactNode; navbar?: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-[var(--navbar-h)] max-w-[1440px] flex-wrap items-center justify-between gap-x-3 px-4 sm:px-6 lg:px-8">
          <span className="text-[15px] font-semibold tracking-[-0.02em]">Zorzi Finance</span>
          {/* Slot da navbar (futuro). */}
          {navbar ?? <nav aria-label="Principal" data-slot="navbar" className="flex-1" />}
          <ThemeToggle />
        </div>
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        {children}
      </main>
    </div>
  )
}
