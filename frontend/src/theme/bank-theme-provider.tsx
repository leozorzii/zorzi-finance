import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { isBank, type Bank } from '@/types/bank'
import { BankThemeContext } from './bank-theme-context'

const STORAGE_KEY = 'zf-bank'

function readInitial(): Bank {
  // O script do index.html já gravou data-bank antes da primeira pintura.
  const fromDom = document.documentElement.dataset.bank
  return isBank(fromDom) ? fromDom : 'all'
}

/**
 * Guarda o cartão selecionado ("all" | "nubank" | "inter") e o publica em
 * `<html data-bank="...">`, onde o CSS (index.css) troca destaque, --primary,
 * --ring e as cores dos gráficos.
 */
export function BankThemeProvider({ children }: { children: ReactNode }) {
  const [bank, setBankState] = useState<Bank>(readInitial)

  useEffect(() => {
    document.documentElement.dataset.bank = bank
  }, [bank])

  const setBank = useCallback((next: Bank) => {
    setBankState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* armazenamento indisponível: vale só nesta sessão */
    }
  }, [])

  const value = useMemo(() => ({ bank, setBank }), [bank, setBank])
  return <BankThemeContext.Provider value={value}>{children}</BankThemeContext.Provider>
}
