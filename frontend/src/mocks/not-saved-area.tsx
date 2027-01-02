import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { NotSavedContext } from './not-saved'

/** Onde os botões que salvariam avisam que não salvam. */
export function NotSavedArea({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState('')
  const say = useCallback((action: string) => setNotice(`${action}: nada é salvo, os dados são fictícios.`), [])
  return (
    <NotSavedContext.Provider value={say}>
      {children}
      {/* Sempre no documento, para o leitor de tela anunciar quando o texto chega. */}
      <p
        role="status"
        className="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-sm rounded-xl bg-foreground px-4 py-2 text-center text-sm text-background empty:hidden md:bottom-6"
      >
        {notice}
      </p>
    </NotSavedContext.Provider>
  )
}
