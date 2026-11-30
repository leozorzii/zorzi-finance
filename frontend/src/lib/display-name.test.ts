import { describe, expect, it } from 'vitest'
import { displayName } from './display-name'

describe('displayName', () => {
  it('tira CNPJ, banco, agência e conta de um Pix a empresa', () => {
    expect(
      displayName('99 TECNOLOGIA LTDA - 29.055.412/4031-93 - 99PAY IP S.A. (0769) Agência: 1 Conta: 39554771-3', 'Transferência enviada pelo Pix'),
    ).toBe('99 TECNOLOGIA LTDA')
    expect(
      displayName('UBER DO BRASIL TECNOLOGIA LTDA. - 21.947 .852/4050-80 - ADYEN DO BRASIL IP LTDA. Agência: 1 Conta: 50143419-3', null),
    ).toBe('UBER DO BRASIL TECNOLOGIA LTDA.')
  })

  it('para no primeiro trecho que é documento, mesmo com " - " no nome', () => {
    expect(
      displayName('Stripe Brasil Soluções de Pagamento - Instituição de Pagamento Ltda. - 78.362.821/6310-99 - EBANX IP LTDA. (0383)', null),
    ).toBe('Stripe Brasil Soluções de Pagamento - Instituição de Pagamento Ltda.')
  })

  it('entende CPF mascarado', () => {
    expect(displayName('ROBERTO ALVES TEIXEIRA - •••.470.121-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 718', null)).toBe('ROBERTO ALVES TEIXEIRA')
    expect(displayName('LUCAS FERREIRA AGUIAR - •••.. 26.812-•• - Banco XP S.A. (0348)', null)).toBe('LUCAS FERREIRA AGUIAR')
  })

  it('remove o sufixo "(Transferência enviada)" e espaços repetidos', () => {
    expect(displayName('THIAGO OLIVEIRA DUARTE                 (Transferência enviada)', null)).toBe('THIAGO OLIVEIRA DUARTE')
  })

  it('mantém nomes simples como vieram', () => {
    expect(displayName('CANTINA BLOCO 7', 'Compra no débito')).toBe('CANTINA BLOCO 7')
    expect(displayName('iFood', 'Compra no débito via NuPay')).toBe('iFood')
  })

  it('usa o tipo do lançamento quando a descrição vem vazia, e nunca devolve vazio', () => {
    expect(displayName('', 'Pagamento de fatura')).toBe('Pagamento de fatura')
    expect(displayName('   ', 'Aplicação RDB')).toBe('Aplicação RDB')
    expect(displayName('', null)).toBe('Sem descrição')
  })
})
