import { makeFormatters, toNumber } from '@/lib/format'

const { moneyExact } = makeFormatters()
export const money = (value: string) => moneyExact(toNumber(value))
