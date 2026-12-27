// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Investment, Investments, RatesRefresh } from '@/types/api'
import { InvestmentsPage } from './investments-page'

const totals = {
  principal: '1000.00',
  gross: '1010.00',
  earnings: '10.00',
  iof: '6.60',
  income_tax: '0.77',
  net: '1002.63',
}

const box: Investment = {
  ...totals,
  id: 'b1',
  name: 'Reserva',
  cdi_percent: '100.00',
  missing_rates: false,
  lots: [{ ...totals, date: '2026-12-02', days: 10, income_tax_percent: '22.5' }],
  movements: [
    { id: 'm1', kind: 'contribution', date: '2026-12-02', amount: '1000.00', closes_all: false, linked: false, shortfall: null },
  ],
}

const data = (over: Partial<Investments> = {}): Investments => ({
  totals,
  items: [box],
  pending: [
    { transaction_id: 't1', kind: 'redemption', date: '2026-12-09', amount: '250.00', bank_type: 'Resgate RDB', account_name: 'Conta' },
  ],
  rates: { last_date: '2026-12-24', annual_rate: '13.65', annual_rate_date: '2026-12-24' },
  ...over,
})

const updated: RatesRefresh = { status: 'updated', message: null, last_date: '2026-12-24' }

const routes = (list = data(), refresh = updated) => ({
  'GET /investments': () => list,
  'POST /investments/rates/refresh': () => refresh,
  'POST /investments': () => ({ id: 'b2' }),
  'POST /investments/b1/movements': () => ({ id: 'm2' }),
  'DELETE /investments/b1/movements/m1': () => new Response(null, { status: 204 }),
})

const body = (calls: ReturnType<typeof mockApi>, url: string) =>
  JSON.parse(String(calls.find((c) => c.method === 'POST' && c.url === url)?.body))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('InvestmentsPage', () => {
  it('mostra bruto e líquido como estimativa, com a data da última taxa', async () => {
    mockApi(routes())
    renderApp(<InvestmentsPage />)
    const card = await screen.findByRole('article', { name: 'Reserva' })
    expect(within(card).getAllByText(/1\.010,00/).length).toBeGreaterThan(0)
    expect(within(card).getAllByText(/1\.002,63/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/estimativa/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/taxas até 24\/12\/2026 · CDI 13,65% ao ano/)).toBeInTheDocument()
  })

  it('avisa quando o Banco Central não responde e continua mostrando os valores', async () => {
    mockApi(routes(data(), { status: 'unavailable', message: 'Não foi possível consultar o Banco Central agora.', last_date: '2026-12-24' }))
    renderApp(<InvestmentsPage />)
    expect(await screen.findByText(/consultar o Banco Central/)).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Reserva' })).toBeInTheDocument()
  })

  it('confirma o vínculo de um resgate importado, podendo zerar a caixinha', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<InvestmentsPage />)
    await user.selectOptions(await screen.findByLabelText(/Caixinha do resgate/), 'b1')
    await user.click(screen.getByLabelText('Zerou a caixinha'))
    await user.click(screen.getByRole('button', { name: /Confirmar resgate/ }))
    await vi.waitFor(() =>
      expect(body(calls, '/api/investments/b1/movements')).toEqual({
        kind: 'redemption',
        transaction_id: 't1',
        closes_all: true,
      }),
    )
  })

  it('registra um aporte manual em formato decimal', async () => {
    const calls = mockApi(routes(data({ pending: [] })))
    const user = userEvent.setup()
    renderApp(<InvestmentsPage />)
    await user.click(await screen.findByRole('button', { name: 'Registrar movimento em Reserva' }))
    await user.type(screen.getByLabelText('Valor (R$)'), '1.500,50')
    await user.type(screen.getByLabelText('Data'), '2026-12-01')
    await user.click(screen.getByRole('button', { name: 'Salvar movimento' }))
    await vi.waitFor(() =>
      expect(body(calls, '/api/investments/b1/movements')).toEqual({
        kind: 'contribution',
        date: '2026-12-01',
        amount: '1500.50',
      }),
    )
  })

  it('cria uma caixinha quando ainda não há nenhuma', async () => {
    const calls = mockApi(routes(data({ items: [], pending: [] })))
    const user = userEvent.setup()
    renderApp(<InvestmentsPage />)
    expect(await screen.findByText(/Nenhuma caixinha ainda/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nova caixinha' }))
    await user.type(screen.getByLabelText('Nome'), 'Viagem')
    await user.click(screen.getByRole('button', { name: 'Salvar caixinha' }))
    await vi.waitFor(() => expect(body(calls, '/api/investments')).toEqual({ name: 'Viagem', cdi_percent: '100' }))
  })

  it('não espera o Banco Central para terminar de salvar', async () => {
    mockApi({ ...routes(data({ pending: [] })), 'POST /investments/rates/refresh': () => new Promise(() => {}) })
    const user = userEvent.setup()
    renderApp(<InvestmentsPage />)
    await user.click(await screen.findByRole('button', { name: 'Registrar movimento em Reserva' }))
    await user.type(screen.getByLabelText('Valor (R$)'), '10')
    await user.type(screen.getByLabelText('Data'), '2026-12-01')
    await user.click(screen.getByRole('button', { name: 'Salvar movimento' }))
    expect(await screen.findByRole('button', { name: 'Registrar movimento em Reserva' })).toBeEnabled()
  })

  it('mostra o erro de carregamento com opção de tentar de novo', async () => {
    mockApi({
      'GET /investments': () => new Response(JSON.stringify({ detail: 'Falhou.' }), { status: 500 }),
      'POST /investments/rates/refresh': () => updated,
    })
    renderApp(<InvestmentsPage />)
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
