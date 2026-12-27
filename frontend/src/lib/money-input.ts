/**
 * O que a pessoa digitou ("1.500,00") -> o texto decimal que a API espera ("1500.00").
 * Só troca pontuação, sem passar por float. Devolve null se não for um valor maior que zero.
 */
export function parseAmount(typed: string): string | null {
  const text = typed.replace(/R\$|\s/g, '')
  let integer: string
  let cents: string | undefined
  // Ponto de milhar é sempre seguido de três dígitos; "99.90" (ponto decimal) também é aceito.
  const local = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text)
  if (local) [, integer, cents] = local
  else {
    const plain = /^(\d+)\.(\d{1,2})$/.exec(text)
    if (!plain) return null
    ;[, integer, cents] = plain
  }
  integer = integer.replaceAll('.', '')
  // O banco guarda até 10 dígitos antes da vírgula.
  if (integer.length > 10 || !/[1-9]/.test(integer + (cents ?? ''))) return null
  return cents ? `${integer}.${cents}` : integer
}
