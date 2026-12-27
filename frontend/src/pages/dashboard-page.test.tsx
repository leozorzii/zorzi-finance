// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dashboardFixture } from '@/test/dashboard-fixture'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import { BankThemeProvider } from '@/theme/bank-theme-provider'
import { DashboardPage } from './dashboard-page'

const renderPage = (route = '/') =>
  renderApp(
    <BankThemeProvider>
      <DashboardPage />
    </BankThemeProvider>,
    route,
  )

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DashboardPage', () => {
  it('pede o mês atual ao backend e mostra o mês que ele devolveu', async () => {
    const calls = mockApi({ 'GET /dashboard': () => dashboardFixture() })
    renderPage()

    expect(await screen.findByText('Novembro de 2026')).toBeInTheDocument()
    expect(calls[0].url).toBe('/api/dashboard?bank=all&basis=date')
    expect(screen.getByLabelText('Mês')).toHaveValue('2026-11')
  })

  it('troca de mês pelas setas e pelo campo', async () => {
    const calls = mockApi({ 'GET /dashboard': () => dashboardFixture() })
    const user = userEvent.setup()
    renderPage('/?mes=2026-01')
    await screen.findByText('Novembro de 2026')

    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await waitFor(() => expect(calls.at(-1)?.url).toContain('month=2025-12'))
    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-02' } })
    await waitFor(() => expect(calls.at(-1)?.url).toContain('month=2026-02'))
  })

  it('a visão por data de caixa muda a consulta e a explicação na tela', async () => {
    const calls = mockApi({ 'GET /dashboard': () => dashboardFixture() })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/no dia em que foi feito/)).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Data de caixa' }))

    expect(screen.getByText(/no vencimento da fatura/)).toBeInTheDocument()
    await waitFor(() => expect(calls.at(-1)?.url).toContain('basis=effective_date'))
  })

  it('oferece importar quando não há gasto nenhum', async () => {
    const data = dashboardFixture()
    const [year] = data.seasonality.years
    mockApi({ 'GET /dashboard': () => ({ ...data, seasonality: { years: [{ ...year, transaction_count: 0 }] } }) })
    renderPage()

    expect(await screen.findByRole('link', { name: 'Importar um CSV' })).toHaveAttribute('href', '/importar')
  })

  it('mostra o erro e deixa tentar de novo', async () => {
    let fail = true
    mockApi({
      'GET /dashboard': () => (fail ? new Response('{"detail":"fora do ar"}', { status: 503 }) : dashboardFixture()),
    })
    const user = userEvent.setup()
    renderPage()

    const retry = await screen.findByRole('button', { name: /tentar/i })
    fail = false
    await user.click(retry)
    expect(await screen.findByText('Novembro de 2026')).toBeInTheDocument()
  })
})

describe('relatório mensal', () => {
  it('mostra as categorias, o dia a dia e o link do CSV do período que está na tela', async () => {
    mockApi({ 'GET /dashboard': () => dashboardFixture({ bank: 'nubank', basis: 'effective_date' }) })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByText('Relatório mensal de gastos'))

    // O endereço vem da resposta (o que está na tela), não do que acabou de ser clicado.
    expect(screen.getByRole('link', { name: 'Baixar despesas em CSV' })).toHaveAttribute(
      'href',
      '/api/reports/monthly.csv?bank=nubank&basis=effective_date&month=2026-11',
    )
    const report = screen.getByTestId('month-report')
    expect(within(report).getByText('Alimentação')).toBeInTheDocument()
    expect(within(report).getByRole('columnheader', { name: 'Outras contas' })).toBeInTheDocument()
    // 3 dias considerados + cabeçalho.
    expect(within(within(report).getByRole('table')).getAllByRole('row')).toHaveLength(4)
  })
})

describe('gráficos desenhados', () => {
  /** O jsdom não mede elementos: sem um tamanho, nenhum SVG do bento é desenhado. */
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private callback: ResizeObserverCallback
        constructor(callback: ResizeObserverCallback) {
          this.callback = callback
        }
        observe() {
          const entry = { contentRect: { width: 400, height: 300 } } as ResizeObserverEntry
          this.callback([entry], this as unknown as ResizeObserver)
        }
        unobserve() {}
        disconnect() {}
      },
    )
  })

  it('mês com líquido zero mostra bruto, reembolsos, categoria e o download', async () => {
    const data = dashboardFixture()
    const [food] = data.categories.items
    mockApi({
      'GET /dashboard': () => ({
        ...data,
        month_spending: {
          ...data.month_spending,
          gross: '40.00',
          refunds: '40.00',
          total: '0.00',
          daily_cumulative: ['0.00', '0.00', '0.00'],
        },
        categories: {
          ...data.categories,
          items: [{ ...food, values: { ...food.values, month: '0.00' }, month_refunds: '40.00' }],
        },
      }),
    })
    renderPage()

    const report = within(await screen.findByTestId('month-report'))
    const line = (label: string) => report.getByText(label).parentElement?.textContent?.replace(/\u00a0/g, ' ')
    expect(line('Gasto bruto')).toContain('R$ 40,00')
    expect(line('Reembolsos abatidos')).toContain('R$ 40,00')
    expect(line('Total do mês')).toContain('R$ 0,00')
    expect(line('Alimentação')).toContain('reembolso de R$ 40,00')
    expect(report.getByRole('link', { name: 'Baixar despesas em CSV' })).toBeInTheDocument()
  })

  it('o radar desenha só os meses com dado e aceita o ponteiro num mês sem dado', async () => {
    mockApi({ 'GET /dashboard': () => dashboardFixture() }) // só outubro e novembro têm dado
    renderPage()
    const radar = await screen.findByRole('img', { name: /2026/ })
    const line = radar.querySelector('path[stroke-width="2.5"]') as SVGPathElement

    await waitFor(() => expect(line.getAttribute('d')).toBeTruthy())
    expect(line.getAttribute('d')?.match(/[MLZ]/g)).toEqual(['M', 'L'])
    expect(radar.querySelectorAll('circle[r="2.5"]')).toHaveLength(2)

    // À direita do centro fica abril, que não tem dado.
    // O jsdom não tem PointerEvent: um MouseEvent com o mesmo nome leva as coordenadas.
    const pointer = new MouseEvent('pointermove', { bubbles: true, clientX: 320, clientY: 200 })
    fireEvent(radar.querySelector('rect') as SVGRectElement, pointer)
    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip).toHaveTextContent('Sem gastos neste período')
  })

  it('a tendência e as ondas são desenhadas com curvas', async () => {
    mockApi({ 'GET /dashboard': () => dashboardFixture() })
    renderPage()
    await screen.findByRole('img', { name: /2026/ })

    await waitFor(() => {
      const curves = [...document.querySelectorAll('svg path')].filter((path) =>
        path.getAttribute('d')?.includes('C'),
      )
      expect(curves.length).toBeGreaterThanOrEqual(3) // tendência (linha e área) e ondas
    })
  })

  it('quem usa teclado ou leitor de tela recebe os valores do radar e dos blocos', async () => {
    mockApi({ 'GET /dashboard': () => dashboardFixture() })
    renderPage()
    const radar = await screen.findByRole('img', { name: /2026/ })
    const label = radar.getAttribute('aria-label')?.replace(/\u00a0/g, ' ')
    expect(label).toContain('R$ 80,00')
    expect(label).toContain('R$ 60,00')

    const tile = await waitFor(() => screen.getAllByRole('listitem').find((el) => el.tabIndex === 0)!)
    fireEvent.focus(tile)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Alimentação')
    fireEvent.blur(tile)
  })
})
