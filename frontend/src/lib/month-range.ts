/**
 * Converte "2026-02" em primeiro e último dia do mês ("2026-02-01", "2026-02-28").
 * O backend só filtra por intervalo de datas, então o mês é calculado aqui.
 * Devolve null se o texto não for um mês válido.
 */
export function monthRange(month: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month)
  if (!match) return null
  const year = Number(match[1])
  const monthNumber = Number(match[2])
  // Dia 0 do mês seguinte = último dia deste mês (já considera ano bissexto).
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const mm = match[2]
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(lastDay).padStart(2, '0')}` }
}

/** Soma meses: shiftMonth('2026-01', -1) -> '2025-12'. */
export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const index = year * 12 + (monthNumber - 1) + delta
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** Mês atual no formato "YYYY-MM", no fuso local do navegador. */
export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}
