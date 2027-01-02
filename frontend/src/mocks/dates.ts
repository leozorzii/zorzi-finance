/** Datas dos mocks: todas contadas a partir do dia de hoje, para rótulos e totais combinarem. */
export function daysAgo(days: number, today: Date = new Date()): Date {
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - days)
}

const short = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' })

/** `03/01` */
export const shortDate = (days: number) => short.format(daysAgo(days))
/** `quinta-feira, 31/12` */
export const longDate = (days: number) => `${weekday.format(daysAgo(days))}, ${shortDate(days)}`
