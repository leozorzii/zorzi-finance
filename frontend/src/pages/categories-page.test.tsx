// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Category } from '@/types/api'
import { CategoriesPage } from './categories-page'

const category = (id: string, name: string, patch: Partial<Category> = {}): Category => ({
  id,
  name,
  color: 'tag-1',
  kind: 'expense',
  is_default: false,
  ...patch,
})
const categories = [
  category('c1', 'Lazer', { is_default: true }),
  category('c2', 'Moradia'),
  category('c3', 'Renda', { kind: 'income', is_default: true }),
]
const base = { 'GET /categories': () => categories, 'GET /rules': () => [], 'GET /rule-runs': () => [] }
const bodyOf = (calls: ReturnType<typeof mockApi>, method: string) =>
  JSON.parse(String(calls.find((call) => call.method === method)?.body))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('CategoriesPage', () => {
  it('separa por tipo e só oferece excluir o que a pessoa criou', async () => {
    mockApi(base)
    renderApp(<CategoriesPage />)

    const expenses = await screen.findByRole('region', { name: 'Gasto' })
    expect(within(expenses).getByText('Moradia')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Renda' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Excluir Moradia' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Excluir Lazer' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Lazer' })).toBeInTheDocument()
  })

  it('cria uma categoria com a cor escolhida', async () => {
    const calls = mockApi({ ...base, 'POST /categories': () => category('c4', 'Impostos') })
    const user = userEvent.setup()
    renderApp(<CategoriesPage />)

    await user.click(await screen.findByRole('button', { name: 'Nova categoria' }))
    await user.type(screen.getByLabelText('Nome'), 'Impostos')
    await user.click(screen.getByRole('radio', { name: 'Verde' }))
    await user.click(screen.getByRole('button', { name: 'Salvar categoria' }))

    expect(bodyOf(calls, 'POST')).toEqual({ name: 'Impostos', color: 'tag-2' })
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })

  it('mostra o erro da API e mantém o formulário', async () => {
    mockApi({
      ...base,
      'PATCH /categories/c2': () =>
        new Response(JSON.stringify({ detail: 'Já existe uma categoria chamada "lazer".' }), { status: 409 }),
    })
    const user = userEvent.setup()
    renderApp(<CategoriesPage />)

    await user.click(await screen.findByRole('button', { name: 'Editar Moradia' }))
    await user.clear(screen.getByLabelText('Nome'))
    await user.type(screen.getByLabelText('Nome'), 'lazer')
    await user.click(screen.getByRole('button', { name: 'Salvar categoria' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe')
    expect(screen.getByLabelText('Nome')).toHaveValue('lazer')
  })

  it('fecha o formulário da categoria que acabou de ser excluída', async () => {
    mockApi({ ...base, 'DELETE /categories/c2': () => new Response(null, { status: 204 }) })
    const user = userEvent.setup()
    renderApp(<CategoriesPage />)

    await user.click(await screen.findByRole('button', { name: 'Editar Moradia' }))
    await user.click(screen.getByRole('button', { name: 'Excluir Moradia' }))
    await user.click(screen.getByRole('button', { name: 'Sim, excluir' }))

    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument())
  })

  it('mostra as regras da categoria em português e abre a edição dela', async () => {
    mockApi({
      ...base,
      'GET /rules': () => [
        {
          id: 'r1',
          name: 'Cinema',
          priority: 1,
          conditions: [{ field: 'description', op: 'contains', value: 'CINE' }],
          category_id: 'c1',
          is_active: true,
          problem: null,
        },
      ],
    })
    const user = userEvent.setup()
    renderApp(<CategoriesPage />)

    const rule = await screen.findByRole('button', { name: 'Editar regra Cinema' })
    expect(rule).toHaveTextContent('CINE')
    await user.click(rule)

    expect(screen.getByRole('form', { name: 'Editar regra Cinema' })).toBeInTheDocument()
  })

  it('abre a lista de regras quando o endereço passa a pedir por elas', async () => {
    const rule = { id: 'r1', name: 'Cinema', conditions: [], category_id: 'c1', is_active: true, problem: null }
    mockApi({ ...base, 'GET /rules': () => [rule] })
    const user = userEvent.setup()
    renderApp(
      <>
        <Link to="/categorias#regras">ir às regras</Link>
        <CategoriesPage />
      </>,
      '/categorias',
    )
    const toggle = await screen.findByRole('button', { name: /Ver a ordem das regras/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(screen.getByRole('link', { name: 'ir às regras' }))

    expect(screen.getByRole('region', { name: 'Lista de regras' })).toBeInTheDocument()
  })

  it('diz por que não excluiu', async () => {
    mockApi({
      ...base,
      'DELETE /categories/c2': () =>
        new Response(JSON.stringify({ detail: 'Não dá para excluir: usada em 1 regra(s).' }), { status: 409 }),
    })
    const user = userEvent.setup()
    renderApp(<CategoriesPage />)

    await user.click(await screen.findByRole('button', { name: 'Excluir Moradia' }))
    await user.click(screen.getByRole('button', { name: 'Sim, excluir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('1 regra(s)')
  })
})
