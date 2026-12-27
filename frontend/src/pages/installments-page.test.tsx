// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Installments } from '@/types/api'
import { InstallmentsPage } from './installments-page'

const data: Installments = {
  total: '1233.33',
  past_due_count: 0,
  months: [
    {
      month: '2027-01',
      total: '1200.00',
      items: [
        {
          account_id: 'acc-1',
          account_name: 'Cartão Teste',
          description: 'Loja Teste',
          category_name: 'Compras online',
          category_color: 'tag-1',
          installment_number: 3,
          total_installments: 4,
          amount: '1200.00',
          due_date: '2027-01-10',
          ambiguous: false,
        },
      ],
    },
    { month: '2027-02', total: '33.33', items: [] },
  ],
}
const nothing: Installments = { total: '0.00', past_due_count: 0, months: [] }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** O Intl separa "R$" do número com um espaço que não quebra. */
const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ')

describe('InstallmentsPage', () => {
  it('mostra o carregamento e depois as parcelas de cada mês, com os totais da API', async () => {
    mockApi({ 'GET /installments': () => data })
    renderApp(<InstallmentsPage />)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando parcelas…')

    const january = await screen.findByRole('region', { name: /janeiro de 2027/i })
    expect(text(january)).toContain('R$ 1.200,00')
    expect(within(january).getByText('Loja Teste')).toBeInTheDocument()
    expect(within(january).getByText('Compras online')).toBeInTheDocument()
    expect(text(january)).toContain('Parcela 3 de 4 · Cartão Teste · vence em 10/01/2027')
    expect(screen.getByRole('region', { name: /fevereiro de 2027/i })).toBeInTheDocument()
    expect(text(document.body)).toContain('R$ 1.233,33')
  })

  it('sinaliza a parcela cuja fatura é incerta', async () => {
    const [january] = data.months
    const unsure = { ...january, items: [{ ...january.items[0], ambiguous: true }] }
    mockApi({ 'GET /installments': () => ({ ...data, months: [unsure] }) })
    renderApp(<InstallmentsPage />)
    expect(await screen.findByText('Fatura incerta')).toBeInTheDocument()
    expect(screen.getByText(/Confira no app do banco/)).toBeInTheDocument()
  })

  it('explica quando não há nada a vencer', async () => {
    mockApi({ 'GET /installments': () => nothing })
    renderApp(<InstallmentsPage />)
    expect(await screen.findByText(/Nenhuma parcela a vencer/)).toBeInTheDocument()
  })

  it('avisa que faltam faturas quando há parcelas em vencimentos passados', async () => {
    mockApi({ 'GET /installments': () => ({ ...nothing, past_due_count: 2 }) })
    renderApp(<InstallmentsPage />)
    expect(await screen.findByText(/2 parcela\(s\) de faturas já vencidas/)).toBeInTheDocument()
  })

  it('mostra o erro e tenta de novo', async () => {
    let fail = true
    mockApi({
      'GET /installments': () => (fail ? new Response('{"detail":"Banco fora do ar"}', { status: 500 }) : nothing),
    })
    const user = userEvent.setup()
    renderApp(<InstallmentsPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Banco fora do ar')
    fail = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText(/Nenhuma parcela a vencer/)).toBeInTheDocument()
  })
})
