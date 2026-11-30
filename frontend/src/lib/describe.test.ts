import { describe as suite, expect, it } from 'vitest'
import { describe } from './describe'

suite('describe', () => {
  it('usa a descrição do banco quando existe, sem alterá-la', () => {
    expect(describe('CANTINA BLOCO 7', 'Compra no débito')).toBe('CANTINA BLOCO 7')
  })

  it('cai no tipo do lançamento quando a descrição vem vazia', () => {
    expect(describe('', 'Pagamento de fatura')).toBe('Pagamento de fatura')
    expect(describe('   ', 'Aplicação RDB')).toBe('Aplicação RDB')
  })

  it('tem um texto neutro quando não há nem descrição nem tipo', () => {
    expect(describe('', null)).toBe('Sem descrição')
  })
})
