export type AccountKind = 'credit_card' | 'checking'

/**
 * Descobre pelo cabeçalho do CSV a que tipo de conta ele pertence (a decisão final é do backend).
 * Fatura do cartão: `date,title,amount`. Extrato da conta: `Data,Valor,Identificador,Descrição`.
 */
export function accountKindForCsv(text: string): AccountKind | null {
  const header = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0]?.toLowerCase().replace(/\s+/g, '') ?? ''
  if (header === 'date,title,amount') return 'credit_card'
  if (header === 'data,valor,identificador,descrição') return 'checking'
  return null
}

/** Lê só o começo do arquivo (o cabeçalho cabe nos primeiros bytes). */
export function readHead(file: Blob, bytes = 512): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => resolve('')
    reader.readAsText(file.slice(0, bytes))
  })
}

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  credit_card: 'fatura do cartão',
  checking: 'extrato da conta corrente',
}
