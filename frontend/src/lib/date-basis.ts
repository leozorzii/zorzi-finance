import type { DateBasis } from '@/types/dashboard'

/** Rótulos do seletor de visão, iguais no painel e em Transações. */
export const BASIS_OPTIONS: { value: DateBasis; label: string }[] = [
  { value: 'date', label: 'Data da compra' },
  { value: 'effective_date', label: 'Data de caixa' },
]
