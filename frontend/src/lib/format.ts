/**
 * Formatação pt-BR. O front só converte para exibir: nenhum cálculo financeiro aqui.
 */

export interface Formatters {
  /** R$ 1.109 (sem centavos; tiles e eixos) */
  money: (n: number) => string
  /** R$ 1.108,96 (valores de destaque) */
  moneyExact: (n: number) => string
  /** R$ 9 mil / R$ 1,2 mi */
  compactMoney: (n: number) => string
  /** 9 mil (eixos, sem símbolo) */
  compact: (n: number) => string
  /** 12,4% (recebe 12.4, não 0.124) */
  percent: (n: number) => string
  /** 1.204 */
  integer: (n: number) => string
}

export function makeFormatters(locale = 'pt-BR', currency = 'BRL'): Formatters {
  const base = { style: 'currency', currency } as const
  const money = new Intl.NumberFormat(locale, { ...base, maximumFractionDigits: 0 })
  const exact = new Intl.NumberFormat(locale, base)
  // Mínimo explícito: sem ele, o número de casas de "R$ 9 mil" depende da versão do Node/navegador
  // (alguns escrevem "R$ 9,0 mil").
  const digits = { minimumFractionDigits: 0, maximumFractionDigits: 1 } as const
  const compactMoney = new Intl.NumberFormat(locale, { ...base, ...digits, notation: 'compact' })
  const compact = new Intl.NumberFormat(locale, { ...digits, notation: 'compact' })
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  return {
    money: (n) => money.format(n),
    moneyExact: (n) => exact.format(n),
    compactMoney: (n) => compactMoney.format(n),
    compact: (n) => compact.format(n),
    percent: (n) => `${percent.format(n)}%`,
    integer: (n) => integer.format(n),
  }
}

/** Valor decimal da API ("144.90") -> número, só para desenhar/exibir. */
export function toNumber(value: string): number {
  return Number(value)
}

export type DeltaDirection = 'up' | 'down' | 'flat'
export type DeltaTone = 'good' | 'bad' | 'neutral'

/**
 * Semântica de gasto: aumento é ruim (vermelho, seta para cima),
 * queda é boa (verde, seta para baixo). Variação menor que 0,05 pontos é "estável".
 * Para métricas em que subir é bom (ex.: poupança), use goodWhen = 'up'.
 */
export function deltaSemantics(
  pct: number,
  goodWhen: 'up' | 'down' = 'down',
): { direction: DeltaDirection; tone: DeltaTone } {
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.05) return { direction: 'flat', tone: 'neutral' }
  const direction: DeltaDirection = pct > 0 ? 'up' : 'down'
  return { direction, tone: direction === goodWhen ? 'good' : 'bad' }
}
