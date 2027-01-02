import type { DateBasis } from '@/types/dashboard'

/** Rótulos do seletor de visão, iguais no painel e em Transações. */
export const BASIS_OPTIONS: { value: DateBasis; label: string }[] = [
  { value: 'date', label: 'Data da compra' },
  { value: 'effective_date', label: 'Data de caixa' },
]

/** O que cada visão conta, no painel do gasto (Início e análise). */
export const BASIS_HELP: Record<DateBasis, string> = {
  date: 'Cada gasto conta no dia em que foi feito.',
  effective_date: 'Compras no cartão contam no vencimento da fatura, quando o dinheiro sai.',
}
