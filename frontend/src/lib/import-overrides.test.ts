import { describe, expect, it } from 'vitest'
import type { ImportPreviewRow } from '@/types/api'
import { buildCategoryOverrides } from './import-overrides'

function row(partial: Partial<ImportPreviewRow>): ImportPreviewRow {
  return {
    index: 0,
    date: '2026-01-10',
    effective_date: '2026-02-10',
    description: 'Loja Teste',
    original_title: 'Loja Teste',
    bank_type: null,
    amount: '-10.00',
    type: 'debit',
    installment_number: null,
    total_installments: null,
    is_bill_payment: false,
    category_id: 'cat-a',
    status: 'new',
    ...partial,
  }
}

describe('buildCategoryOverrides', () => {
  it('envia toda escolha feita à mão em linhas novas, mesmo igual à sugestão', () => {
    const rows = [row({ index: 0 }), row({ index: 1 }), row({ index: 2, status: 'duplicate' })]
    const result = buildCategoryOverrides(rows, { 0: 'cat-a', 1: 'cat-b', 2: 'cat-c' })
    expect(result).toEqual({ '0': 'cat-a', '1': 'cat-b' })
  })

  it('aceita linha sem categoria sugerida', () => {
    const rows = [row({ index: 3, category_id: null })]
    expect(buildCategoryOverrides(rows, { 3: 'cat-z' })).toEqual({ '3': 'cat-z' })
  })

  it('devolve objeto vazio sem correções', () => {
    expect(buildCategoryOverrides([row({})], {})).toEqual({})
  })
})
