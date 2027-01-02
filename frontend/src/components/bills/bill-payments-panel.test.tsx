// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { BillPayments, PaymentSide, PaymentSuggestion } from '@/types/api'
import { BillPaymentsPanel } from './bill-payments-panel'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const side = (id: string, account: string, amount = '100.00'): PaymentSide => ({
  transaction_id: id,
  account_name: account,
  date: '2026-01-10',
  amount,
})

const suggestion = (payment: string, receipt: string, card: string, ambiguous = false): PaymentSuggestion => ({
  payment: side(payment, 'Conta'),
  receipt: side(receipt, card),
  ambiguous,
  bill_due_date: '2026-01-10',
  bill_total: '300.00',
  is_partial: true,
})

const empty: BillPayments = { suggestions: [], links: [], unmatched: [] }

describe('pagamentos de fatura', () => {
  it('só liga depois da confirmação e avisa que o pagamento é parcial', async () => {
    const calls = mockApi({
      'GET /bill-payments': () => ({ ...empty, suggestions: [suggestion('p1', 'r1', 'Cartão')] }),
      'POST /bill-payments/links': () => ({ pair_id: 'x' }),
    })
    renderApp(<BillPaymentsPanel />)
    const user = userEvent.setup()

    expect(await screen.findByText(/Pagamento parcial/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Ligar' }))
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Sim, ligar' }))

    const post = calls.find((call) => call.method === 'POST')
    expect(JSON.parse(String(post?.body))).toEqual({ payment_id: 'p1', receipt_id: 'r1' })
  })

  it('no caso ambíguo não escolhe nada sozinho', async () => {
    const calls = mockApi({
      'GET /bill-payments': () => ({
        ...empty,
        suggestions: [suggestion('p1', 'r1', 'Cartão A', true), suggestion('p1', 'r2', 'Cartão B', true)],
      }),
      'POST /bill-payments/links': () => ({ pair_id: 'x' }),
    })
    renderApp(<BillPaymentsPanel />)
    const user = userEvent.setup()

    const group = await screen.findByRole('group', { name: /Qual é o par/ })
    const link = screen.getByRole('button', { name: 'Ligar o escolhido' })
    expect(within(group).getAllByRole('radio').some((radio) => (radio as HTMLInputElement).checked)).toBe(false)
    expect((link as HTMLButtonElement).disabled).toBe(true)

    await user.click(within(group).getByRole('radio', { name: /Cartão B/ }))
    await user.click(link)

    const post = calls.find((call) => call.method === 'POST')
    expect(JSON.parse(String(post?.body))).toEqual({ payment_id: 'p1', receipt_id: 'r2' })
  })

  it('desfaz uma ligação confirmada', async () => {
    const calls = mockApi({
      'GET /bill-payments': () => ({
        ...empty,
        links: [{ pair_id: 'x', payment: side('p1', 'Conta'), receipt: side('r1', 'Cartão') }],
      }),
      'DELETE /bill-payments/links/x': () => new Response(null, { status: 204 }),
    })
    renderApp(<BillPaymentsPanel />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: /Desligar/ }))
    await user.click(screen.getByRole('button', { name: 'Sim, desligar' }))

    expect(calls.some((call) => call.method === 'DELETE')).toBe(true)
  })

  it('liga em lote só as sugestões de par único, uma a uma', async () => {
    const calls = mockApi({
      'GET /bill-payments': () => ({
        ...empty,
        suggestions: [
          suggestion('p1', 'r1', 'Cartão'),
          suggestion('p2', 'r2', 'Cartão'),
          suggestion('p3', 'r3', 'Cartão A', true),
          suggestion('p3', 'r4', 'Cartão B', true),
        ],
      }),
      'POST /bill-payments/links': () => ({ pair_id: 'x' }),
    })
    renderApp(<BillPaymentsPanel />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Ligar as 2 de par único' }))
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Sim, ligar todas' }))

    await waitFor(() => expect(calls.filter((call) => call.method === 'POST')).toHaveLength(2))
    expect(calls.filter((call) => call.method === 'POST').map((call) => JSON.parse(String(call.body)).payment_id)).toEqual(['p1', 'p2'])
    expect(calls.filter((call) => call.method === 'POST').map((call) => JSON.parse(String(call.body)).require_unique)).toEqual([true, true])
  })

  it('no lote, para na primeira falha e diz quantas ligou', async () => {
    let posts = 0
    mockApi({
      'GET /bill-payments': () => ({
        ...empty,
        suggestions: [suggestion('p1', 'r1', 'Cartão'), suggestion('p2', 'r2', 'Cartão'), suggestion('p3', 'r3', 'Cartão')],
      }),
      'POST /bill-payments/links': () =>
        ++posts === 2
          ? new Response(JSON.stringify({ detail: 'Esse lançamento já está ligado.' }), { status: 409 })
          : { pair_id: 'x' },
    })
    renderApp(<BillPaymentsPanel />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Ligar as 3 de par único' }))
    await user.click(screen.getByRole('button', { name: 'Sim, ligar todas' }))

    expect((await screen.findByRole('alert')).textContent).toBe('1 de 3 ligadas. Esse lançamento já está ligado.')
    expect(posts).toBe(2)
  })

  it('a confirmação aberta não passa a valer para pares que chegaram depois', async () => {
    let unlinked = false
    const linked = {
      pair_id: 'par',
      payment: suggestion('p0', 'r0', 'Cartão').payment,
      receipt: suggestion('p0', 'r0', 'Cartão').receipt,
    }
    const calls = mockApi({
      'GET /bill-payments': () => ({
        ...empty,
        links: unlinked ? [] : [linked],
        suggestions: (unlinked ? ['3', '4'] : ['1', '2']).map((n) => suggestion(`p${n}`, `r${n}`, 'Cartão')),
      }),
      'DELETE /bill-payments/links/par': () => {
        unlinked = true
        return new Response(null, { status: 204 })
      },
      'POST /bill-payments/links': () => ({ pair_id: 'x' }),
    })
    renderApp(<BillPaymentsPanel />)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Ligar as 2 de par único' }))
    await user.click(screen.getByRole('button', { name: /^Desligar o pagamento/ }))
    await user.click(screen.getByRole('button', { name: 'Sim, desligar' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Sim, ligar todas' })).toBeNull())
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('mostra o estado vazio', async () => {
    mockApi({ 'GET /bill-payments': () => empty })
    renderApp(<BillPaymentsPanel />)

    expect(await screen.findByText(/Nenhum pagamento de fatura importado/)).toBeTruthy()
  })
})
