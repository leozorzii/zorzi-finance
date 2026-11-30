import { describe, expect, it } from 'vitest'
import { matchesSearch, normalizeSearch } from './search'

describe('busca', () => {
  it('ignora acentos e maiúsculas', () => {
    expect(normalizeSearch('  FARMÁCIA   Bem  ')).toBe('farmacia bem')
    expect(matchesSearch('FARMACIA BEM ESTAR 12', 'farmácia')).toBe(true)
  })

  it('exige todas as palavras, em qualquer ordem', () => {
    expect(matchesSearch('Compra no débito CANTINA BLOCO 7', 'bloco cantina')).toBe(true)
    expect(matchesSearch('Compra no débito CANTINA BLOCO 7', 'cantina farmacia')).toBe(false)
  })

  it('busca vazia aceita tudo', () => {
    expect(matchesSearch('qualquer coisa', '   ')).toBe(true)
  })
})
