// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReviewCard } from '@/components/home/review-card'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { PaymentSide } from '@/types/api'
import { ReviewPage } from './review-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const side = (id: string): PaymentSide => ({ transaction_id: id, account_name: 'Conta', date: '2026-01-10', amount: '100.00' })
const suggestion = (receipt: string) => ({
  payment: side('p1'),
  receipt: side(receipt),
  ambiguous: true,
  bill_due_date: '2026-01-10',
  bill_total: null,
  is_partial: false,
})
const empty = {
  'GET /categories': () => [{ id: 'cat-p', name: 'A confirmar', color: 'tag-1', kind: 'pending', is_default: true }],
  'GET /transactions': () => ({ items: [], total: 0 }),
  'GET /bill-payments': () => ({ suggestions: [], links: [], unmatched: [side('sem-par')] }),
  'GET /investments': () => ({ pending: [] }),
  'GET /fixed-expenses': () => ({ items: [] }),
}
const transaction = {
  id: 'tx-1',
  category_id: 'cat-p',
  description: 'Pix Teste',
  bank_type: 'Transferência',
  amount: '-10.00',
  date: '2026-01-05',
}

describe('fila para revisar', () => {
  it('conta um pagamento com duas sugestões como um, e o sem par não conta', async () => {
    mockApi({
      ...empty,
      'GET /transactions': () => ({ items: [transaction], total: 1 }),
      'GET /bill-payments': () => ({
        suggestions: [suggestion('r1'), suggestion('r2')],
        links: [],
        unmatched: [side('sem-par')],
      }),
    })
    renderApp(<ReviewCard />)

    const card = await screen.findByRole('region', { name: 'Para revisar' })
    expect(await within(card).findByText('2')).toBeInTheDocument()
    expect(within(card).getByText('Pix Teste')).toBeInTheDocument()
  })

  it('diz que não há nada só quando conseguiu olhar tudo', async () => {
    mockApi(empty)
    renderApp(<ReviewPage />)

    expect(await screen.findByText('Nada para revisar.')).toBeInTheDocument()
  })

  it.each(['/transactions', '/bill-payments', '/investments', '/fixed-expenses'])(
    'com %s fora do ar mostra o erro, nunca "nada"',
    async (path) => {
      mockApi({ ...empty, [`GET ${path}`]: () => new Response('{"detail":"Fora do ar"}', { status: 500 }) })
      renderApp(<ReviewPage />)

      expect(await screen.findByRole('alert')).toHaveTextContent('Fora do ar')
      expect(screen.queryByText('Nada para revisar.')).not.toBeInTheDocument()
    },
  )

  it('confirma a categoria de um lançamento a confirmar', async () => {
    const calls = mockApi({
      ...empty,
      'GET /categories': () => [
        { id: 'cat-p', name: 'A confirmar', color: 'tag-1', kind: 'pending', is_default: true },
        { id: 'cat-r', name: 'Renda', color: 'tag-2', kind: 'income', is_default: true },
      ],
      'GET /transactions': () => ({ items: [transaction], total: 1 }),
      'PATCH /transactions/tx-1/category': () => transaction,
    })
    const user = userEvent.setup()
    renderApp(<ReviewPage />)

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Categoria de Pix Teste' }), 'cat-r')

    expect(JSON.parse(String(calls.find((call) => call.method === 'PATCH')?.body))).toEqual({ category_id: 'cat-r' })
  })
})
