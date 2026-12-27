import { toNumber } from '@/lib/format'
import type { MovementKind } from '@/types/api'

export { money } from '@/components/fixed/money'

// Até duas casas: o `percent` de lib/format arredonda para uma, e 13,65% viraria 13,7%.
const digits = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
export const percent = (value: string) => `${digits.format(toNumber(value))}%`

export const KIND_LABEL: Record<MovementKind, string> = { contribution: 'Aporte', redemption: 'Resgate' }
