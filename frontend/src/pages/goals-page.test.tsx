// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Category, Goal, GoalProgress, Goals } from '@/types/api'
import { GoalsPage } from './goals-page'

const progress = (over: Partial<GoalProgress>): GoalProgress => ({
  start: '2026-12-01',
  end: '2026-12-31',
  target: '100.00',
  actual: '50.00',
  remaining: '50.00',
  percent: '50.0',
  status: 'ok',
  closed: false,
  ...over,
})

const delivery: Goal = {
  id: 'g1',
  kind: 'category',
  period: 'month',
  category: { id: 'c1', name: 'Delivery', color: 'tag-7' },
  ended: false,
  current: progress({ actual: '120.00', remaining: '-20.00', percent: '120.0', status: 'over' }),
  history: [progress({ start: '2026-11-01', end: '2026-11-30', closed: true })],
  this_period: '2026-12-01',
  versions: [{ starts_on: '2026-11-01', amount: '100.00' }],
}
const saving: Goal = {
  id: 'g2',
  kind: 'saving',
  period: 'month',
  category: null,
  ended: false,
  current: progress({ actual: '100.00', remaining: '0.00', percent: '100.0', status: 'reached' }),
  history: [],
  this_period: '2026-12-01',
  versions: [{ starts_on: '2026-12-01', amount: '100.00' }],
}
const data: Goals = { month: '2026-12', goals: [saving, delivery] }
const categories: Category[] = [
  { id: 'c1', name: 'Delivery', color: 'tag-7', kind: 'expense', is_default: false },
  { id: 'c2', name: 'Renda', color: 'tag-2', kind: 'income', is_default: false },
]

const routes = (goals: Goals = data) => ({
  'GET /goals': () => goals,
  'GET /categories': () => categories,
  'POST /goals': () => ({ id: 'novo' }),
  'PUT /goals/g1': () => ({ id: 'g1' }),
  'DELETE /goals/g1': () => new Response(null, { status: 204 }),
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** O Intl separa "R$" do número com um espaço que não quebra. */
const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ')

describe('GoalsPage', () => {
  it('mostra carregamento, o progresso em texto e o histórico', async () => {
    mockApi(routes())
    renderApp(<GoalsPage />)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando metas…')

    const card = await screen.findByRole('article', { name: /Delivery/ })
    expect(text(card)).toContain('R$ 120,00 de R$ 100,00')
    expect(text(card)).toContain('Estourou')
    expect(text(card)).toContain('Passou R$ 20,00')
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(text(card)).toContain('novembro de 2026')
    expect(text(card)).toContain('Batida')

    const savingCard = screen.getByRole('article', { name: /Meta de aporte/ })
    expect(text(savingCard)).toContain('Atingida')
  })

  it('mostra o estado vazio e o erro com nova tentativa', async () => {
    mockApi(routes({ month: '2026-12', goals: [] }))
    renderApp(<GoalsPage />)
    expect(await screen.findByText(/Nenhuma meta ainda/)).toBeInTheDocument()
    cleanup()

    mockApi({ ...routes(), 'GET /goals': () => new Response('{"detail":"Falhou."}', { status: 500 }) })
    renderApp(<GoalsPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Falhou.')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('cria um limite por categoria, enviando o valor como texto decimal', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<GoalsPage />)

    await user.click(await screen.findByRole('button', { name: 'Nova meta' }))
    const form = screen.getByRole('form', { name: 'Nova meta' })
    expect(within(form).queryByRole('option', { name: 'Renda' })).not.toBeInTheDocument()
    await user.selectOptions(await within(form).findByLabelText('Categoria'), 'c1')
    await user.selectOptions(within(form).getByLabelText('Período'), 'week')
    await user.type(within(form).getByLabelText('Valor (R$)'), '1.500,00')
    await user.click(within(form).getByRole('button', { name: 'Salvar meta' }))

    const post = calls.find((call) => call.method === 'POST')
    expect(JSON.parse(String(post?.body))).toEqual({
      kind: 'category',
      period: 'week',
      category_id: 'c1',
      amount: '1500.00',
    })
  })

  it('avisa quando o valor não é válido, sem chamar a API', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<GoalsPage />)

    const card = await screen.findByRole('article', { name: /Delivery/ })
    await user.click(within(card).getByRole('button', { name: /^Editar/ }))
    const input = within(card).getByLabelText('Valor (R$)')
    await user.clear(input)
    await user.type(input, '0')
    await user.click(within(card).getByRole('button', { name: 'Salvar meta' }))

    expect(within(card).getByRole('alert')).toHaveTextContent('Informe um valor maior que zero')
    expect(calls.some((call) => call.method === 'PUT')).toBe(false)
  })

  it('não oferece editar nem encerrar ao ver um período que já terminou', async () => {
    mockApi(routes({ month: '2026-11', goals: [{ ...delivery, current: progress({ closed: true }) }] }))
    renderApp(<GoalsPage />)

    const card = await screen.findByRole('article', { name: /Delivery/ })

    expect(within(card).queryByRole('button', { name: /^(Editar|Encerrar)/ })).not.toBeInTheDocument()
  })

  it('avisa que editar ou encerrar apaga os valores futuros', async () => {
    const planned: Goal = {
      ...delivery,
      versions: [
        { starts_on: '2026-11-01', amount: '100.00' },
        { starts_on: '2027-02-01', amount: '180.00' },
        { starts_on: '2028-01-01', amount: null },
      ],
    }
    mockApi(routes({ month: '2026-12', goals: [planned] }))
    const user = userEvent.setup()
    renderApp(<GoalsPage />)
    const card = await screen.findByRole('article', { name: /Delivery/ })

    await user.click(within(card).getByRole('button', { name: /^Editar/ }))
    // Sem data, vale a partir de hoje.
    expect(within(card).getByRole('status')).toHaveTextContent(
      'mudanças planejadas a partir de fevereiro de 2027. Ao salvar, elas são apagadas, e este valor passa a valer de dezembro de 2026 em diante',
    )
    const start = within(card).getByLabelText(/Vale a partir de/)
    await user.type(start, '2027-02')
    // Só sobra o fim do plano: apagá-lo faria a meta valer para sempre.
    expect(within(card).getByRole('status')).toHaveTextContent('a partir de janeiro de 2028')
    await user.clear(start)
    await user.type(start, '2028-01')
    expect(within(card).queryByRole('status')).not.toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Cancelar' }))
    await user.click(within(card).getByRole('button', { name: /^Encerrar/ }))
    expect(within(card).getByText(/planejadas desde fevereiro de 2027 também serão apagadas/)).toBeInTheDocument()
  })

  it('não avisa quando a meta não tem mudança futura', async () => {
    mockApi(routes())
    const user = userEvent.setup()
    renderApp(<GoalsPage />)
    const card = await screen.findByRole('article', { name: /Delivery/ })

    await user.click(within(card).getByRole('button', { name: /^Encerrar/ }))
    expect(within(card).getByText('Encerrar a partir do período atual?')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Cancelar' }))
    await user.click(within(card).getByRole('button', { name: /^Editar/ }))
    expect(within(card).queryByRole('status')).not.toBeInTheDocument()
  })

  it('edita a partir de um mês escolhido e encerra com confirmação', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    renderApp(<GoalsPage />)
    const card = await screen.findByRole('article', { name: /Delivery/ })

    await user.click(within(card).getByRole('button', { name: /^Editar/ }))
    expect(within(card).getByLabelText('Valor (R$)')).toHaveValue('100,00')
    await user.type(within(card).getByLabelText(/Vale a partir de/), '2026-11')
    await user.click(within(card).getByRole('button', { name: 'Salvar meta' }))
    const put = calls.find((call) => call.method === 'PUT')
    expect(JSON.parse(String(put?.body))).toEqual({ amount: '100.00', starts_on: '2026-11-01' })

    await user.click(await within(card).findByRole('button', { name: /^Encerrar/ }))
    await user.click(within(card).getByRole('button', { name: 'Sim, encerrar' }))
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true)
  })
})
