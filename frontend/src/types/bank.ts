import type { Institution } from './api'

/** Cartão selecionado no topo da página: "all" soma todos. */
export type Bank = 'all' | 'nubank' | 'inter'

export const BANKS: readonly Bank[] = ['all', 'nubank', 'inter']

export const BANK_LABEL: Record<Bank, string> = {
  all: 'Todos',
  nubank: 'Nubank',
  inter: 'Inter',
}

/** Nome de cada instituição, inclusive as que não têm cartão próprio no seletor. */
export const INSTITUTION_LABEL: Record<Institution, string> = {
  nubank: 'Nubank',
  inter: 'Inter',
  other: 'Outras contas',
}

export function isBank(value: unknown): value is Bank {
  return value === 'all' || value === 'nubank' || value === 'inter'
}
