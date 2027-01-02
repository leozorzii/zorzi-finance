// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Account } from '@/types/api'
import { AccountsPage } from './accounts-page'

const card: Account = {
  id: 'acc-1',
  name: 'Cartão Teste',
  type: 'credit_card',
  institution: 'nubank',
  closing_day: 3,
  due_day: 10,
  transaction_count: 11,
}
const empty: Account = { ...card, id: 'acc-2', name: 'Conta Vazia', type: 'checking', closing_day: null, due_day: null, transaction_count: 0 }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AccountsPage', () => {
  it('cria um cartão só depois de escolher fechamento e vencimento', async () => {
    const calls = mockApi({ 'GET /imports': () => [], 'GET /accounts': () => [], 'POST /accounts': () => card })
    const user = userEvent.setup()
    renderApp(<AccountsPage />)
    expect(await screen.findByText(/Nenhuma conta ainda/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Nova conta' }))
    await user.type(screen.getByLabelText('Nome'), 'Cartão Teste')
    expect(screen.getByRole('button', { name: 'Salvar conta' })).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Dia do fechamento da fatura'), '3')
    await user.selectOptions(screen.getByLabelText('Dia do vencimento da fatura'), '10')
    await user.click(screen.getByRole('button', { name: 'Salvar conta' }))

    expect(await screen.findByText('Conta Cartão Teste criada.')).toBeInTheDocument()
    expect(JSON.parse(String(calls.find((call) => call.method === 'POST')?.body))).toEqual({
      name: 'Cartão Teste',
      type: 'credit_card',
      institution: 'nubank',
      closing_day: 3,
      due_day: 10,
    })
  })

  it('ao mudar os dias de um cartão em uso, pergunta sobre o que já foi importado', async () => {
    const calls = mockApi({
      'GET /imports': () => [], 'GET /accounts': () => [card],
      'PATCH /accounts/acc-1': () => ({ ...card, closing_day: 5, recalculated: 0 }),
    })
    const user = userEvent.setup()
    renderApp(<AccountsPage />)
    await user.click(await screen.findByRole('button', { name: 'Editar Cartão Teste' }))
    expect(screen.getByLabelText('Tipo')).toBeDisabled()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Dia do fechamento da fatura'), '5')
    await user.click(screen.getByRole('radio', { name: /Manter como estão/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar conta' }))

    await waitFor(() =>
      expect(JSON.parse(String(calls.find((call) => call.method === 'PATCH')?.body))).toMatchObject({
        closing_day: 5,
        recalculate_effective_dates: false,
      }),
    )
  })

  it('só oferece excluir conta sem lançamentos, e pede confirmação', async () => {
    const calls = mockApi({
      'GET /imports': () => [], 'GET /accounts': () => [card, empty],
      'DELETE /accounts/acc-2': () => new Response(null, { status: 204 }),
    })
    const user = userEvent.setup()
    renderApp(<AccountsPage />)

    await user.click(await screen.findByRole('button', { name: 'Excluir Conta Vazia' }))
    expect(screen.queryByRole('button', { name: 'Excluir Cartão Teste' })).not.toBeInTheDocument()
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Sim, excluir' }))
    expect(await screen.findByText('Conta Conta Vazia excluída.')).toBeInTheDocument()
  })

  it('mostra o erro do carregamento', async () => {
    mockApi({ 'GET /imports': () => [], 'GET /accounts': () => new Response('{"detail":"Banco fora do ar"}', { status: 500 }) })
    renderApp(<AccountsPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Banco fora do ar')
  })
})
