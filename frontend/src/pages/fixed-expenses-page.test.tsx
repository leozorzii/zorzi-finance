// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Category, FixedExpenses, FixedOccurrence } from '@/types/api'
import { FixedExpensesPage } from './fixed-expenses-page'

const occurrence = (over: Partial<FixedOccurrence>): FixedOccurrence => ({
  expense_id: 'e1',
  name: 'Academia',
  category: { id: 'c1', name: 'Saúde', color: 'tag-3' },
  due_day: 10,
  due_date: '2026-12-10',
  expected: '99.90',
  status: 'overdue',
  ended: false,
  payment: null,
  suggestions: [],
  ...over,
})

const debit = {
  id: 't1',
  description: 'Compra no débito - Academia',
  bank_type: 'Compra no débito',
  date: '2026-12-09',
  amount: '101.00',
  account_name: 'Conta',
}

const data = (items: FixedOccurrence[], over: Partial<FixedExpenses> = {}): FixedExpenses => ({
  month: '2026-12',
  closed: false,
  expected_total: '149.80',
  paid_total: '49.90',
  open_total: '99.90',
  items,
  ...over,
})

const gym = occurrence({ suggestions: [debit] })
const phone = occurrence({
  expense_id: 'e2',
  name: 'Celular',
  status: 'paid',
  expected: '49.90',
  payment: { paid_on: '2026-12-05', amount: '49.90', transaction: null },
})
const categories: Category[] = [
  { id: 'c1', name: 'Saúde', color: 'tag-3', kind: 'expense', is_default: false },
  { id: 'c2', name: 'Renda', color: 'tag-2', kind: 'income', is_default: false },
]

const routes = (list: FixedExpenses = data([gym, phone])) => ({
  'GET /fixed-expenses': () => list,
  'GET /categories': () => categories,
  'POST /fixed-expenses': () => ({ id: 'novo' }),
  'PUT /fixed-expenses/e1': () => ({ id: 'e1' }),
  'DELETE /fixed-expenses/e1': () => new Response(null, { status: 204 }),
  'PUT /fixed-expenses/e1/months/2026-12/link': () => new Response(null, { status: 204 }),
  'PUT /fixed-expenses/e1/months/2026-12/payment': () => new Response(null, { status: 204 }),
  'DELETE /fixed-expenses/e2/months/2026-12/payment': () => new Response(null, { status: 204 }),
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ')
const card = (name: string) => screen.findByRole('article', { name: new RegExp(name) })

describe('FixedExpensesPage', () => {
  it('mostra carregamento, os totais e o estado de cada gasto', async () => {
    mockApi(routes())
    renderApp(<FixedExpensesPage />)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando gastos fixos…')

    expect(text(await card('Academia'))).toContain('Vencido')
    expect(text(await card('Academia'))).toContain('Vence em 10/12/2026')
    expect(text(await card('Celular'))).toContain('Pago')
    expect(text(screen.getByRole('list', { name: 'Totais do mês' }))).toContain('R$ 99,90')
  })

  it('mostra o estado vazio e o erro', async () => {
    mockApi(routes(data([])))
    renderApp(<FixedExpensesPage />)
    expect(await screen.findByText(/Nenhum gasto fixo neste mês/)).toBeInTheDocument()
    cleanup()

    mockApi({ ...routes(), 'GET /fixed-expenses': () => new Response('{"detail":"Falhou."}', { status: 500 }) })
    renderApp(<FixedExpensesPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Falhou.')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('confirma o lançamento sugerido só quando o usuário pede', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<FixedExpensesPage />)
    const article = await card('Academia')
    expect(text(article)).toContain('R$ 101,00')
    expect(calls.every((call) => call.method === 'GET')).toBe(true)

    await user.click(within(article).getByRole('button', { name: /^Confirmar lançamento de 09\/12\/2026/ }))

    const put = calls.find((call) => call.method === 'PUT')
    expect(put?.url).toContain('/fixed-expenses/e1/months/2026-12/link')
    expect(JSON.parse(String(put?.body))).toEqual({ transaction_id: 't1' })
  })

  it('marca como pago sem lançamento e desmarca', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<FixedExpensesPage />)
    const article = await card('Academia')

    await user.click(within(article).getByRole('button', { name: 'Marcar como pago: Academia' }))
    const value = within(article).getByLabelText('Valor pago (R$)')
    expect(value).toHaveValue('99,90')
    await user.clear(value)
    await user.type(value, '95,00')
    await user.click(within(article).getByRole('button', { name: 'Salvar pagamento' }))
    const put = calls.find((call) => call.method === 'PUT')
    expect(JSON.parse(String(put?.body))).toEqual({ amount: '95.00' })

    await user.click(within(await card('Celular')).getByRole('button', { name: /^Desmarcar/ }))
    await user.click(screen.getByRole('button', { name: 'Sim, desmarcar' }))
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true)
  })

  it('um gasto pago tem um só "Opções", com desmarcar, editar e encerrar', async () => {
    mockApi(routes())
    renderApp(<FixedExpensesPage />)
    const article = await card('Celular')

    expect(within(article).getAllByText('Opções')).toHaveLength(1)
    const actions = within(within(article).getByText('Opções').closest('details')!)
    for (const name of [/^Desmarcar/, /^Editar/, /^Encerrar/])
      expect(actions.getByRole('button', { name })).toBeInTheDocument()
  })

  it('cria um gasto fixo, enviando o valor como texto decimal', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<FixedExpensesPage />)

    await user.click(await screen.findByRole('button', { name: 'Novo gasto fixo' }))
    const form = screen.getByRole('form', { name: 'Novo gasto fixo' })
    expect(within(form).queryByRole('option', { name: 'Renda' })).not.toBeInTheDocument()
    await user.type(within(form).getByLabelText('Nome'), 'Internet')
    await user.selectOptions(await within(form).findByLabelText('Categoria'), 'c1')
    await user.type(within(form).getByLabelText('Valor previsto (R$)'), '1.109,90')
    await user.type(within(form).getByLabelText('Dia do vencimento'), '31')
    await user.click(within(form).getByRole('button', { name: 'Salvar gasto fixo' }))

    const post = calls.find((call) => call.method === 'POST')
    expect(JSON.parse(String(post?.body))).toEqual({
      name: 'Internet',
      category_id: 'c1',
      amount: '1109.90',
      due_day: 31,
    })
  })

  it('edita a partir do mês que está na tela', async () => {
    const calls = mockApi(routes(data([gym], { month: '2027-03' })))
    const user = userEvent.setup()
    renderApp(<FixedExpensesPage />)
    const article = await card('Academia')

    await user.click(within(article).getByRole('button', { name: /^Editar/ }))
    await user.click(within(article).getByRole('button', { name: 'Salvar gasto fixo' }))

    const put = calls.find((call) => call.method === 'PUT')
    expect(JSON.parse(String(put?.body))).toMatchObject({ amount: '99.90', starts_on: '2027-03-01' })
  })

  it('não oferece editar nem encerrar num mês que já passou', async () => {
    mockApi(routes(data([gym], { month: '2026-11', closed: true })))
    renderApp(<FixedExpensesPage />)

    const article = await card('Academia')

    expect(within(article).queryByRole('button', { name: /^(Editar|Encerrar)/ })).not.toBeInTheDocument()
  })
})
