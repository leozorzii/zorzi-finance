// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { TransactionsPage } from './transactions-page'

const accounts = [
  { id: 'acc-1', name: 'Nubank Cartão', type: 'credit_card', closing_day: 5, due_day: 12, institution: 'nubank' },
]
const categories = [
  { id: 'cat-out', name: 'Outros', color: 'neutral', kind: 'expense' },
  { id: 'cat-app', name: 'Transporte por app', color: 'tag-1', kind: 'expense' },
]
const transaction = {
  id: 'tx-1',
  account_id: 'acc-1',
  category_id: 'cat-out',
  description: 'Corrida Teste',
  bank_type: 'Compra no débito',
  note: null,
  amount: '-18.90',
  date: '2026-03-02',
  effective_date: '2026-04-12',
  type: 'debit',
  installment_number: 2,
  total_installments: 4,
  exclude_from_reports: false,
  import_id: 'imp-1',
}

/** Abre a linha, onde ficam a categoria e a nota. */
async function openRow(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('button', { name: `Categoria e nota: ${name}` }))
}

function renderPage(route = '/transacoes') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <TransactionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('TransactionsPage', () => {
  it('mostra as entradas e saídas de tudo o que o filtro encontra', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 120, total_in: '2500.00', total_out: '-1108.96' }),
    })
    renderPage()

    const summary = await screen.findByRole('region', { name: 'Totais do filtro' })
    expect(summary).toHaveTextContent(/Lançamentos\s*120/)
    expect(summary).toHaveTextContent(/Entradas\s*R\$\s2\.500,00/)
    expect(summary).toHaveTextContent(/Saídas\s*-R\$\s1\.108,96/)
  })

  it('avisa que os totais antigos estão sendo atualizados enquanto o filtro novo carrega', async () => {
    let calls = 0
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () =>
        ++calls === 1
          ? { items: [transaction], total: 1, total_in: '0.00', total_out: '-18.90' }
          : new Promise(() => {}),
    })
    const user = userEvent.setup()
    renderPage()

    const summary = await screen.findByRole('region', { name: 'Totais do filtro' })
    expect(summary).toHaveAttribute('aria-busy', 'false')
    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-1')

    await waitFor(() => expect(summary).toHaveAttribute('aria-busy', 'true'))
    expect(summary).toHaveTextContent('Atualizando…')
  })

  it('filtra por mês, conta e categoria enviando o intervalo de datas', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('Corrida Teste')
    expect(screen.getByText('2/4')).toBeInTheDocument()
    expect(screen.getByText(/18,90/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-02' } })
    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-1')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'cat-app')

    await waitFor(() => {
      const last = calls.filter((call) => call.url.startsWith('/api/transactions?')).at(-1)
      expect(last?.url).toBe(
        '/api/transactions?account_id=acc-1&category_id=cat-app&date_from=2026-02-01&date_to=2026-02-28&limit=50&offset=0',
      )
    })
  })

  it('guarda os outros filtros atrás de "Filtros", que conta os ligados', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    const user = userEvent.setup()
    renderPage('/transacoes?visao=caixa')

    const button = screen.getByRole('button', { name: 'Filtros (1)' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await screen.findByRole('option', { name: 'Nubank Cartão' })
    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-1')

    expect(button).toHaveAccessibleName('Filtros (2)')
  })

  it('agrupa por dia, e só a linha aberta tem categoria e nota para editar', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({
        items: [
          transaction,
          { ...transaction, id: 'tx-2', description: 'Lanche Teste' },
          { ...transaction, id: 'tx-3', description: 'Livro Teste', date: '2026-03-01' },
        ],
        total: 3,
        total_in: '0.00',
        total_out: '-56.70',
      }),
    })
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('Lanche Teste')
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      'Segunda-feira, 02/03/2026',
      'Domingo, 01/03/2026',
    ])
    expect(screen.queryByLabelText(/^Categoria de /)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Nota de /)).not.toBeInTheDocument()

    await openRow(user, 'Lanche Teste')

    expect(screen.getByLabelText('Categoria de Lanche Teste')).toBeInTheDocument()
    expect(screen.getByLabelText('Nota de Lanche Teste')).toBeInTheDocument()
    expect(screen.queryByLabelText('Categoria de Corrida Teste')).not.toBeInTheDocument()
  })

  it('a nota aparece na linha fechada', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [{ ...transaction, note: 'Volta da prova' }], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    renderPage()

    expect(await screen.findByText('Nota: Volta da prova')).toBeInTheDocument()
  })

  it('o botão da linha abre e fecha', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    const user = userEvent.setup()
    renderPage()

    const row = await screen.findByRole('button', { name: 'Categoria e nota: Corrida Teste' })
    await user.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'true')

    await user.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Nota de Corrida Teste')).not.toBeInTheDocument()
  })

  it('usa a data da compra por padrão e troca para a data de caixa', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Corrida Teste')
    expect(screen.getByRole('rowheader', { name: 'Segunda-feira, 02/03/2026' })).toBeInTheDocument()
    expect(calls.some((call) => call.url.includes('basis='))).toBe(false)

    await user.click(screen.getByRole('radio', { name: 'Data de caixa' }))

    expect(await screen.findByRole('rowheader', { name: 'Domingo, 12/04/2026' })).toBeInTheDocument()
    await waitFor(() => expect(calls.at(-1)?.url).toContain('basis=effective_date'))
  })

  it('abre na data de caixa quando o endereço pede', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    renderPage('/transacoes?visao=caixa')

    expect(await screen.findByRole('rowheader', { name: 'Domingo, 12/04/2026' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Data de caixa' })).toBeChecked()
    expect(calls.find((call) => call.url.startsWith('/api/transactions?'))?.url).toContain('basis=effective_date')
  })

  it('volta para a primeira página ao trocar a visão', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 120, total_in: '0.00', total_out: '-99.00' }),
    })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Próxima' }))
    await waitFor(() => expect(calls.at(-1)?.url).toContain('offset=50'))

    await user.click(screen.getByRole('radio', { name: 'Data de caixa' }))

    await waitFor(() => expect(calls.at(-1)?.url).toContain('basis=effective_date'))
    expect(calls.at(-1)?.url).toContain('offset=0')
  })

  it('filtra os lançamentos fora dos relatórios', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Corrida Teste')

    await user.selectOptions(screen.getByLabelText('Relatórios'), 'excluded')
    await waitFor(() => {
      const last = calls.filter((call) => call.url.startsWith('/api/transactions?')).at(-1)
      expect(last?.url).toContain('exclude_from_reports=true')
    })

    await user.selectOptions(screen.getByLabelText('Relatórios'), 'counted')
    await waitFor(() => {
      const last = calls.filter((call) => call.url.startsWith('/api/transactions?')).at(-1)
      expect(last?.url).toContain('exclude_from_reports=false')
    })
  })

  it('mostra estado vazio quando não há lançamentos', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [], total: 0, total_in: '0.00', total_out: '-99.00' }),
    })
    renderPage()
    // Sem filtro escolhido, o aviso aponta para a importação.
    expect(await screen.findByText(/Traga os do banco em “Importar CSV”/)).toBeInTheDocument()
  })

  it('mostra erro da API com opção de tentar de novo', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => new Response(JSON.stringify({ detail: 'Falha no banco.' }), { status: 500 }),
    })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha no banco.')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('mostra o tipo quando a descrição do banco vem vazia', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({
        items: [{ ...transaction, description: '', bank_type: 'Pagamento de fatura', installment_number: null, total_installments: null }],
        total: 1,
      }),
    })
    renderPage()

    expect(await screen.findByText('Pagamento de fatura')).toBeInTheDocument()
    await openRow(userEvent.setup(), 'Pagamento de fatura')
    expect(screen.getByLabelText('Categoria de Pagamento de fatura')).toBeInTheDocument()
  })

  it('salva a nota ao sair do campo, sem mexer na descrição do banco', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
      'PATCH /transactions/tx-1/note': () => ({ ...transaction, note: 'almoço' }),
    })
    const user = userEvent.setup()
    renderPage()

    await openRow(user, 'Corrida Teste')
    const input = screen.getByLabelText('Nota de Corrida Teste')
    await user.type(input, 'almoço')
    await user.tab()

    await waitFor(() => {
      const patch = calls.find((call) => call.method === 'PATCH' && call.url.endsWith('/note'))
      expect(JSON.parse(String(patch?.body))).toEqual({ note: 'almoço' })
    })
    expect(screen.getByText('Corrida Teste')).toBeInTheDocument()
  })

  it('não perde a nota quando a gravação falha e a linha é fechada', async () => {
    let fail = true
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
      'PATCH /transactions/tx-1/note': () =>
        fail ? new Response('{"detail":"Indisponível."}', { status: 503 }) : { ...transaction, note: 'almoço' },
    })
    const user = userEvent.setup()
    renderPage()
    const row = await screen.findByRole('button', { name: 'Categoria e nota: Corrida Teste' })

    await user.click(row)
    await user.type(screen.getByLabelText('Nota de Corrida Teste'), 'almoço')
    await user.click(row)

    expect(await screen.findByText('Nota não salva')).toBeInTheDocument()
    await user.click(row)
    expect(screen.getByLabelText('Nota de Corrida Teste')).toHaveValue('almoço')

    fail = false
    await user.click(screen.getByRole('button', { name: 'Tentar salvar a nota' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tentar salvar a nota' })).not.toBeInTheDocument())
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(2)
  })

  it('agrupa as linhas antigas pela visão delas enquanto a visão nova carrega', async () => {
    let requests = 0
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () =>
        ++requests === 1
          ? { items: [transaction], total: 1, total_in: '0.00', total_out: '-18.90' }
          : new Promise(() => {}),
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Corrida Teste')

    await user.click(screen.getByRole('button', { name: /^Filtros/ }))
    await user.click(screen.getByRole('radio', { name: 'Data de caixa' }))

    await waitFor(() => expect(requests).toBe(2))
    expect(screen.getByRole('rowheader')).toHaveTextContent('Segunda-feira, 02/03/2026')
  })

  it('troca a categoria de um lançamento via PATCH', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /transactions': () => ({ items: [transaction], total: 1, total_in: '0.00', total_out: '-99.00' }),
      'PATCH /transactions/tx-1/category': () => ({ ...transaction, category_id: 'cat-app' }),
    })
    const user = userEvent.setup()
    renderPage()

    await openRow(user, 'Corrida Teste')
    await user.selectOptions(screen.getByLabelText('Categoria de Corrida Teste'), 'cat-app')

    await waitFor(() => {
      const patch = calls.find((call) => call.method === 'PATCH')
      expect(JSON.parse(String(patch?.body))).toEqual({ category_id: 'cat-app' })
    })
  })
})
