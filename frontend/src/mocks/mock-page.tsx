import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { MockBadge } from './mock-badge'
import { NotSavedArea } from './not-saved-area'

/** O destaque escolhido para um cartão, em finanças, não colore os outros módulos. */
function useNeutralAccent() {
  useLayoutEffect(() => {
    const root = document.documentElement
    const bank = root.dataset.bank
    root.dataset.bank = 'all'
    return () => {
      root.dataset.bank = bank
    }
  }, [])
}

/** Moldura de toda tela fictícia: título, selo e o aviso de que nada é salvo. */
export function MockPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  useNeutralAccent()
  return (
    <NotSavedArea>
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          <MockBadge />
        </div>
        {children}
      </div>
    </NotSavedArea>
  )
}
