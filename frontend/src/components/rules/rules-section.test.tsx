// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Rule } from '@/types/api'
import { RulesSection, type RuleEditing } from './rules-section'

const categories = [
  { id: 'cat-fun', name: 'Lazer', color: 'tag-3', kind: 'expense' },
  { id: 'cat-app', name: 'Transporte por app', color: 'tag-1', kind: 'expense' },
]
const rule = (id: string, name: string, patch: Partial<Rule> = {}): Rule => ({
  id,
  name,
  conditions: [{ field: 'description', op: 'contains', value: name.toLowerCase() }],
  category_id: 'cat-app',
  is_active: true,
  origin: 'default',
  problem: null,
  ...patch,
})
const rules = [rule('r1', 'Uber'), rule('r2', 'Quebrada', { problem: 'regex inválida', origin: 'user' })]
const base = {
  'GET /rules': () => rules,
  'GET /categories': () => categories,
  'GET /rule-runs': () => [],
}
const bodyOf = (calls: ReturnType<typeof mockApi>, method: string, path: string) =>
  JSON.parse(String(calls.find((call) => call.method === method && call.url === `/api${path}`)?.body))

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function RulesPage() {
  const [editing, setEditing] = useState<RuleEditing>(null)
  return <RulesSection editing={editing} onEditingChange={setEditing} defaultOpen />
}

describe('RulesSection', () => {
  it('lista as regras na ordem e diz qual está sendo ignorada', async () => {
    mockApi(base)
    renderApp(<RulesPage />)

    const list = await screen.findByRole('region', { name: 'Lista de regras' })
    expect(within(list).getAllByRole('heading').map((item) => item.textContent)).toEqual(['Uber', 'Quebrada'])
    expect(within(list).getByText(/ignorada: regex inválida/)).toBeInTheDocument()
  })

  it('testa a regra antes de salvar e depois cria', async () => {
    const calls = mockApi({
      ...base,
      'POST /rules/test': () => ({
        matched: 12,
        already_in_category: 3,
        samples: [
          { id: 't', date: '2026-01-02', description: 'Cinema Teste', bank_type: null, amount: '-30.00', category_id: null },
        ],
      }),
      'POST /rules': () => rule('r3', 'Cinema'),
    })
    const user = userEvent.setup()
    renderApp(<RulesPage />)
    const open = await screen.findByRole('button', { name: 'Nova regra' })
    await waitFor(() => expect(open).toBeEnabled())
    await user.click(open)

    await user.type(screen.getByLabelText('Nome da regra'), 'Cinema')
    await user.type(screen.getByLabelText('Texto ou valor'), 'cinema')
    await user.selectOptions(screen.getByLabelText('Vai para a categoria'), 'cat-fun')
    await user.click(screen.getByRole('button', { name: 'Testar regra' }))

    expect(await screen.findByText(/Atinge 12 lançamento/)).toBeInTheDocument()
    expect(screen.getByText('Cinema Teste')).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST' && call.url === '/api/rules')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Salvar regra' }))
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument())
    expect(bodyOf(calls, 'POST', '/rules')).toEqual({
      name: 'Cinema',
      conditions: [{ field: 'description', op: 'contains', value: 'cinema' }],
      category_id: 'cat-fun',
    })
  })

  it('mostra a mensagem do backend quando a regra é inválida e mantém o formulário', async () => {
    mockApi({
      ...base,
      'PATCH /rules/r1': () => new Response('{"detail":"Regra inválida: regex inválida"}', { status: 422 }),
    })
    const user = userEvent.setup()
    renderApp(<RulesPage />)
    await user.click(await screen.findByRole('button', { name: 'Editar Uber' }))
    await user.click(screen.getByRole('button', { name: 'Salvar regra' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Regra inválida')
    expect(screen.getByLabelText('Nome da regra')).toHaveValue('Uber')
  })

  it('reordena, desativa e exclui (com confirmação)', async () => {
    const calls = mockApi({
      ...base,
      'PUT /rules/order': () => [rules[1], rules[0]],
      'PATCH /rules/r1': () => rule('r1', 'Uber', { is_active: false }),
      'DELETE /rules/r1': () => new Response(null, { status: 204 }),
    })
    const user = userEvent.setup()
    renderApp(<RulesPage />)

    await user.click(await screen.findByRole('button', { name: 'Descer Uber' }))
    await waitFor(() => expect(bodyOf(calls, 'PUT', '/rules/order')).toEqual({ ids: ['r2', 'r1'] }))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Uber ativa' })).toBeEnabled())
    await user.click(screen.getByRole('switch', { name: 'Uber ativa' }))
    await waitFor(() => expect(bodyOf(calls, 'PATCH', '/rules/r1')).toEqual({ is_active: false }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Excluir Uber' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Excluir Uber' }))
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Sim, excluir' }))
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true))
  })
})

describe('foco do teclado', () => {
  it('continua no botão depois de reordenar, para poder descer mais de uma posição', async () => {
    let current = rules
    const calls = mockApi({
      ...base,
      'GET /rules': () => current,
      'PUT /rules/order': () => (current = [rules[1], rules[0]]),
    })
    const user = userEvent.setup()
    renderApp(<RulesPage />)
    ;(await screen.findByRole('button', { name: 'Descer Uber' })).focus()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(screen.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Quebrada'))
    await waitFor(() => expect(calls.filter((call) => call.url === '/api/rules')).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Descer Uber' })).toHaveFocus()
  })

  it('volta ao botão ao cancelar, e vai ao título quando o que tinha foco some', async () => {
    mockApi({ ...base, 'PATCH /rules/r1': () => rules[0] })
    const user = userEvent.setup()
    renderApp(<RulesPage />)
    await user.click(await screen.findByRole('button', { name: 'Excluir Uber' }))
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Excluir Uber' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Editar Uber' }))
    expect(screen.getByLabelText('Nome da regra')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Salvar regra' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Regras' })).toHaveFocus())
  })
})

describe('Aplicar ao que já foi importado', () => {
  const change = (id: string, originKnown: boolean) => ({
    transaction_id: id,
    from_category_id: 'cat-app',
    to_category_id: 'cat-fun',
    date: '2026-01-02',
    description: `Loja ${id}`,
    bank_type: null,
    amount: '-30.00',
    rule_name: 'Cinema',
    origin_known: originKnown,
  })

  it('envia só o que está marcado; o de origem desconhecida começa desmarcado', async () => {
    const calls = mockApi({
      ...base,
      'GET /rule-runs/preview': () => ({ changes: [change('t1', true), change('t2', false)], protected: 5, warnings: [] }),
      'POST /rule-runs': () => ({ id: 'run', created_at: '2026-01-02T00:00:00Z', changed: 1 }),
    })
    const user = userEvent.setup()
    renderApp(<RulesPage />)

    await user.click(await screen.findByRole('button', { name: 'Ver o que mudaria' }))
    expect(await screen.findByText(/5 lançamento\(s\) ficariam diferentes/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Aplicar a 1 lançamento(s)' }))

    expect(await screen.findByText('1 lançamento(s) mudaram de categoria.')).toBeInTheDocument()
    expect(bodyOf(calls, 'POST', '/rule-runs')).toEqual({
      changes: [{ transaction_id: 't1', from_category_id: 'cat-app', to_category_id: 'cat-fun' }],
    })
  })

  it('desfaz uma aplicação e conta o que ficou como estava', async () => {
    mockApi({
      ...base,
      'GET /rule-runs': () => [{ id: 'run', created_at: '2026-01-02T12:00:00Z', changed: 4 }],
      'DELETE /rule-runs/run': () => ({ restored: 3, skipped: 1 }),
    })
    const user = userEvent.setup()
    renderApp(<RulesPage />)

    await user.click(await screen.findByRole('button', { name: /Desfazer aplicação/ }))
    await user.click(screen.getByRole('button', { name: 'Sim, desfazer' }))
    expect(await screen.findByText(/3 lançamento\(s\) voltaram.*1 ficaram como estão/)).toBeInTheDocument()
  })
})
