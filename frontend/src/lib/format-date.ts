/** "2026-03-05" -> "05/03/2026". Troca o texto direto, sem Date, para não sofrer com fuso. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-')
  return year && month && day ? `${day}/${month}/${year}` : iso
}

/** "2027-01-01" -> "Sexta-feira, 01/01/2027": o título de um dia na lista. */
export function formatDayHeading(iso: string): string {
  const day = iso.slice(0, 10)
  // UTC nas duas pontas: a data não tem hora e não pode mudar de dia com o fuso.
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(date)
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${formatDate(day)}`
}

/** Data e hora de um timestamp ISO no fuso do navegador, em pt-BR. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}
