// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { BankThemeProvider } from '@/theme/bank-theme-provider'
import { getDashboardMock } from '@/mocks/dashboard'
import { DashboardPage } from './dashboard-page'
import { AccountsPage } from './accounts-page'
import { RulesPage } from './rules-page'

function page(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><BankThemeProvider>{children}</BankThemeProvider></QueryClientProvider>)
  return userEvent.setup()
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('cadastra cartão com fechamento e vencimento numéricos', async () => {
  const calls = mockApi({
    'GET /accounts': () => [],
    'POST /accounts': () => ({ id: 'new' }),
  })
  const user = page(<AccountsPage />)
  await screen.findByText('Nenhuma conta cadastrada.')
  await user.type(screen.getByLabelText('Nome da conta'), 'Cartão teste')
  await user.selectOptions(screen.getByLabelText('Tipo de conta'), 'credit_card')
  await user.type(screen.getByLabelText('Dia de fechamento'), '4')
  await user.type(screen.getByLabelText('Dia de vencimento'), '10')
  await user.click(screen.getByText('Criar conta'))
  await screen.findByText(/Conta criada/)
  expect(JSON.parse(String(calls.find(c => c.method === 'POST')?.body))).toEqual({
    name: 'Cartão teste', type: 'credit_card', institution: 'nubank', closing_day: 4, due_day: 10,
  })
})

it('testa sem salvar e limpa a contagem ao editar a condição', async () => {
  // jsdom não implementa o comportamento modal nativo do navegador.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const calls = mockApi({
    'GET /categories': () => [{ id: 'cat', name: 'Saúde', color: 'tag-4' }],
    'GET /rules': () => [],
    'POST /rules/test': () => ({ matches: 3 }),
    'POST /rules': () => ({ id: 'new' }),
  })
  const user = page(<RulesPage />)
  await user.click(await screen.findByText('Nova regra'))
  await user.type(screen.getByLabelText('Nome da regra'), 'Teste')
  const field = screen.getByLabelText('Valor da condição 1')
  await user.type(field, 'ACADEMIA')
  await user.click(screen.getByText('Testar regra'))
  await screen.findByText(/3 lançamento/)
  expect(calls.some(c => c.url === '/api/rules' && c.method === 'POST')).toBe(false)
  await user.type(field, ' LOCAL')
  expect(screen.queryByText(/3 lançamento/)).not.toBeInTheDocument()
  await user.click(screen.getByText('Salvar regra'))
  await screen.findByText('Regra salva.')
})

it('envia banco, mês e visão de caixa e trata mês vazio', async () => {
  const data = getDashboardMock('all')
  data.month_spending.total = '0.00'
  const calls = mockApi({ 'GET /dashboard': () => data })
  const user = page(<DashboardPage />)
  await screen.findByText('Ainda não há gastos neste mês')
  await user.selectOptions(screen.getByLabelText('Agrupar gastos por'), 'effective_date')
  await user.click(screen.getByText('Inter'))
  await waitFor(() => expect(calls.at(-1)?.url).toMatch(/bank=inter&month=\d{4}-\d{2}&basis=effective_date/))
})
