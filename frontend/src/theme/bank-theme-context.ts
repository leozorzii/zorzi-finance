import { createContext, useContext } from 'react'
import type { Bank } from '@/types/bank'

export interface BankThemeContextValue {
  bank: Bank
  setBank: (bank: Bank) => void
}

export const BankThemeContext = createContext<BankThemeContextValue | null>(null)

export function useBankTheme(): BankThemeContextValue {
  const context = useContext(BankThemeContext)
  if (!context) throw new Error('useBankTheme precisa estar dentro de <BankThemeProvider>')
  return context
}
