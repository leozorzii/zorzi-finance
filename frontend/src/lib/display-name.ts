/**
 * Nome legível de um lançamento, só para exibir. O texto original do banco nunca é alterado:
 * a tela mostra este nome e guarda o original no tooltip.
 *
 * "99 TECNOLOGIA LTDA - 29.055.412/4031-93 - 99PAY IP S.A. (0769) Agência: 1 Conta: 3-3"
 *   -> "99 TECNOLOGIA LTDA"
 * "ROBERTO ALVES (Transferência enviada)" -> "ROBERTO ALVES"
 * "" (Pagamento de fatura) -> o tipo do lançamento
 */
const DOCUMENT_PART = /^[\d•.\s/-]+$/

export function displayName(description: string, bankType: string | null): string {
  const text = description.replace(/\s+/g, ' ').trim()
  if (!text) return bankType?.trim() || 'Sem descrição'

  const parts = text.split(' - ')
  // O primeiro trecho só de dígitos/pontuação (CNPJ ou CPF mascarado) marca o fim do nome.
  const documentAt = parts.findIndex((part, i) => i > 0 && DOCUMENT_PART.test(part) && /[\d•]/.test(part))
  const name = (documentAt > 0 ? parts.slice(0, documentAt).join(' - ') : text)
    .replace(/\s*\(Transferência enviada\)\s*$/i, '')
    .trim()
  return name || text
}
