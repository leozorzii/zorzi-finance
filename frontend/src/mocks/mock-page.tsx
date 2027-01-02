import { useCallback, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { MockBadge } from './mock-badge'
import { NotSavedContext } from './not-saved'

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
  const [notice, setNotice] = useState('')
  const say = useCallback((action: string) => setNotice(`${action}: nada é salvo, os dados são fictícios.`), [])

  return (
    <NotSavedContext.Provider value={say}>
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          <MockBadge />
        </div>
        {children}
        {/* Sempre no documento, para o leitor de tela anunciar quando o texto chega. */}
        <p
          role="status"
          className="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-sm rounded-xl bg-foreground px-4 py-2 text-center text-sm text-background empty:hidden md:bottom-6"
        >
          {notice}
        </p>
      </div>
    </NotSavedContext.Provider>
  )
}
