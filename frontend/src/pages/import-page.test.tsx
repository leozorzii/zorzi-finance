// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { ImportPreview } from '@/types/api'
import { ImportPage } from './import-page'

const card = { id: 'acc-1', name: 'Nubank Cartão', type: 'credit_card', closing_day: 5, due_day: 12, institution: 'nubank' }
const accounts = [card]
const categories = [
  { id: 'cat-out', name: 'Outros', color: 'neutral', kind: 'expense' },
  { id: 'cat-app', name: 'Transporte por app', color: 'tag-1', kind: 'expense' },
  { id: 'cat-transfer', name: 'Transferência interna', color: 'tag-8', kind: 'transfer' },
]
const preview: ImportPreview = {
  format: 'nubank_card',
  account_id: 'acc-1',
  new_count: 2,
  duplicate_count: 1,
  warnings: [],
  rows: [
    {
      index: 0,
      date: '2026-03-02',
      effective_date: '2026-04-12',
      description: 'Corrida Teste',
      original_title: 'Corrida Teste',
      bank_type: 'Compra no débito',
      amount: '-18.90',
      type: 'debit',
      installment_number: null,
      total_installments: null,
      is_bill_payment: false,
      category_id: 'cat-out',
      status: 'new',
    },
    {
      index: 1,
      date: '2026-03-01',
      effective_date: '2026-04-12',
      description: 'Loja Repetida',
      original_title: 'Loja Repetida',
      bank_type: null,
      amount: '-5.00',
      type: 'debit',
      installment_number: null,
      total_installments: null,
      is_bill_payment: false,
      category_id: 'cat-out',
      status: 'duplicate',
    },
    {
      index: 2,
      date: '2026-03-09',
      effective_date: '2026-03-09',
      description: '',
      original_title: 'Pagamento de fatura',
      bank_type: 'Pagamento de fatura',
      amount: '-794.63',
      type: 'debit',
      installment_number: null,
      total_installments: null,
      is_bill_payment: true,
      category_id: 'cat-transfer',
      status: 'new',
    },
  ],
}

function renderPage() {
  return renderApp(<ImportPage />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ImportPage', () => {
  it('gera prévia, envia só as correções de categoria ao confirmar e mostra o resultado', async () => {
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /imports': () => [],
      'POST /imports/preview': () => preview,
      'POST /imports': () => ({ import_id: 'imp-1', imported: 1, skipped_duplicates: 1 }),
    })
    const user = userEvent.setup()
    renderPage()

    await screen.findByRole('option', { name: /Nubank Cartão/ })
    const file = new File(['date,title,amount\n'], 'fatura.csv', { type: 'text/csv' })
    await user.upload(screen.getByLabelText('Arquivo CSV'), file)
    await user.click(screen.getByRole('button', { name: 'Gerar prévia' }))

    const select = await screen.findByLabelText('Categoria de Corrida Teste')
    expect(screen.getByText('Já importada')).toBeInTheDocument()
    // A categoria sempre aparece com nome e cor; pagamento de fatura é transferência fora dos relatórios.
    expect(screen.getByText('Transferência interna', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('Fora dos relatórios')).toBeInTheDocument()
    expect(screen.queryByText('Revisar')).not.toBeInTheDocument()
    // O banco não mandou descrição: a tela mostra o tipo do lançamento, sem inventar texto.
    expect(screen.getAllByText('Pagamento de fatura').length).toBeGreaterThan(0)
    await user.selectOptions(select, 'cat-app')
    await user.click(screen.getByRole('button', { name: 'Confirmar importação' }))

    await screen.findByText(/1 lançamento\(s\) importado\(s\); 1 duplicado\(s\) pulado\(s\)/)
    const confirm = calls.find((call) => call.method === 'POST' && call.url === '/api/imports')
    const form = confirm?.body as FormData
    expect(form.get('account_id')).toBe('acc-1')
    expect(JSON.parse(String(form.get('category_overrides')))).toEqual({ '0': 'cat-app' })
  })

  it('mostra a mensagem do backend quando a prévia falha', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /imports': () => [],
      'POST /imports/preview': () =>
        new Response(JSON.stringify({ detail: 'Formato de arquivo não reconhecido.' }), { status: 422 }),
    })
    const user = userEvent.setup()
    renderPage()

    await screen.findByRole('option', { name: /Nubank Cartão/ })
    await user.upload(screen.getByLabelText('Arquivo CSV'), new File(['x'], 'ruim.csv', { type: 'text/csv' }))
    await user.click(screen.getByRole('button', { name: 'Gerar prévia' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Formato de arquivo não reconhecido.')
  })

  it('desfaz uma importação do histórico após confirmação inline', async () => {
    let logs = [
      {
        id: 'imp-9',
        account_id: 'acc-1',
        filename: 'fatura-marco.csv',
        format: 'nubank_card',
        transaction_count: 3,
        total_credit: '0.00',
        total_debit: '120.00',
        created_at: '2026-03-10T12:00:00Z',
      },
    ]
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /imports': () => logs,
      'DELETE /imports/imp-9': () => {
        logs = []
        return { removed: 3 }
      },
    })
    const user = userEvent.setup()
    renderPage()

    const item = (await screen.findByText('fatura-marco.csv')).closest('li') as HTMLElement
    await user.click(within(item).getByRole('button', { name: 'Desfazer' }))
    await user.click(within(item).getByRole('button', { name: 'Sim, desfazer' }))

    await screen.findByText(/3 lançamento\(s\) removido\(s\)/)
    await waitFor(() => expect(screen.getByText('Nenhuma importação ainda.')).toBeInTheDocument())
    expect(calls.some((call) => call.method === 'DELETE' && call.url === '/api/imports/imp-9')).toBe(true)
  })

  it('fechar as opções encerra o "desfazer" que esperava confirmação', async () => {
    mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /imports': () => [
        {
          id: 'imp-9',
          account_id: 'acc-1',
          filename: 'fatura-marco.csv',
          format: 'nubank_card',
          transaction_count: 3,
          total_credit: '0.00',
          total_debit: '120.00',
          created_at: '2026-03-10T12:00:00Z',
        },
      ],
    })
    const user = userEvent.setup()
    renderPage()
    const item = (await screen.findByText('fatura-marco.csv')).closest('li') as HTMLElement
    const summary = within(item).getByLabelText('Opções de fatura-marco.csv')

    await user.click(summary)
    await user.click(within(item).getByRole('button', { name: 'Desfazer' }))
    await user.click(summary)
    await user.click(summary)

    await waitFor(() => expect(within(item).queryByRole('button', { name: 'Sim, desfazer' })).toBeNull())
  })
})

describe('correção que vira regra', () => {
  it('oferece a regra na linha corrigida, salva e refaz a prévia mantendo a correção', async () => {
    let previews = 0
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /imports': () => [],
      'POST /imports/preview': () => {
        previews += 1
        return { ...preview, warnings: previews > 1 ? ['A regra "Velha" foi ignorada.'] : [] }
      },
      'POST /rules': () => ({ id: 'r' }),
    })
    const user = userEvent.setup()
    renderApp(<ImportPage />)
    await screen.findByRole('option', { name: /Nubank Cartão/ })
    await user.upload(screen.getByLabelText(/CSV/), new File(['date,title,amount\n'], 'f.csv', { type: 'text/csv' }))
    await user.click(await screen.findByRole('button', { name: /prévia/i }))
    const select = await screen.findByRole('combobox', { name: /Categoria.*Corrida Teste/ })
    expect(screen.queryByRole('button', { name: /Criar regra a partir de/ })).not.toBeInTheDocument()

    await user.selectOptions(select, 'cat-app')
    await user.click(screen.getByRole('button', { name: 'Criar regra a partir de Corrida Teste' }))
    expect(screen.getByLabelText('Texto ou valor')).toHaveValue('Corrida Teste')
    await user.click(screen.getByRole('button', { name: 'Salvar regra' }))

    expect(await screen.findByText(/A prévia abaixo já considera a regra nova/)).toBeInTheDocument()
    expect(previews).toBe(2)
    expect(screen.getByText('A regra "Velha" foi ignorada.')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /Categoria.*Corrida Teste/ })).toHaveValue('cat-app')
    expect(JSON.parse(String(calls.find((call) => call.url === '/api/rules')?.body))).toMatchObject({
      conditions: [{ field: 'description', op: 'contains', value: 'Corrida Teste' }],
      category_id: 'cat-app',
    })
  })
})

describe('escolha feita à mão', () => {
  it('continua sendo enviada quando a regra criada faz a sugestão coincidir com ela', async () => {
    let previews = 0
    const calls = mockApi({
      'GET /accounts': () => accounts,
      'GET /categories': () => categories,
      'GET /imports': () => [],
      'POST /imports/preview': () => {
        previews += 1
        if (previews === 1) return preview
        const rows = preview.rows.map((row) => (row.index === 0 ? { ...row, category_id: 'cat-app' } : row))
        return { ...preview, rows }
      },
      'POST /rules': () => ({ id: 'r' }),
      'POST /imports': () => ({ import_id: 'imp-1', imported: 2, skipped_duplicates: 1, warnings: [] }),
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('option', { name: /Nubank Cartão/ })
    await user.upload(screen.getByLabelText('Arquivo CSV'), new File(['date,title,amount\n'], 'f.csv', { type: 'text/csv' }))
    await user.click(screen.getByRole('button', { name: 'Gerar prévia' }))

    await user.selectOptions(await screen.findByLabelText('Categoria de Corrida Teste'), 'cat-app')
    await user.click(screen.getByRole('button', { name: 'Criar regra a partir de Corrida Teste' }))
    await user.click(screen.getByRole('button', { name: 'Salvar regra' }))
    await screen.findByText(/A prévia abaixo já considera a regra nova/)
    await user.click(screen.getByRole('button', { name: 'Confirmar importação' }))

    await screen.findByText(/2 lançamento\(s\) importado\(s\)/)
    const confirm = calls.find((call) => call.method === 'POST' && call.url === '/api/imports')
    const form = confirm?.body as FormData
    expect(JSON.parse(String(form.get('category_overrides')))).toEqual({ '0': 'cat-app' })
  })
})

describe('prévia de outra conta ou de outro arquivo', () => {
  const second = { ...card, id: 'acc-2', name: 'Cartão Reserva' }
  const csv = (name: string) => new File(['date,title,amount\n'], name, { type: 'text/csv' })

  /** Resposta que só chega quando o teste mandar. */
  function deferred() {
    let release = () => {}
    const response = new Promise<ImportPreview>((resolve) => {
      release = () => resolve(preview)
    })
    return { response, release }
  }

  async function openPage(previewHandler: () => unknown) {
    const calls = mockApi({
      'GET /accounts': () => [card, second],
      'GET /categories': () => categories,
      'GET /imports': () => [],
      'POST /imports/preview': previewHandler,
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('option', { name: /Nubank Cartão/ })
    await user.upload(screen.getByLabelText('Arquivo CSV'), csv('um.csv'))
    await user.click(screen.getByRole('button', { name: 'Gerar prévia' }))
    return { user, calls }
  }

  /** Deixa a resposta atrasada ser lida e processada pela tela. */
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))

  it('some ao trocar a conta', async () => {
    const { user } = await openPage(() => preview)
    await screen.findByRole('button', { name: 'Confirmar importação' })

    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-2')

    expect(screen.queryByRole('button', { name: 'Confirmar importação' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Categoria de Corrida Teste')).not.toBeInTheDocument()
  })

  it('ignora a resposta de uma prévia pedida para a conta anterior', async () => {
    const slow = deferred()
    const { user } = await openPage(() => slow.response)

    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-2')
    slow.release()
    await settle()

    expect(screen.queryByRole('button', { name: 'Confirmar importação' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gerar prévia' })).toBeEnabled()
  })

  it('ignora a resposta de uma prévia pedida para o arquivo anterior', async () => {
    const slow = deferred()
    const { user } = await openPage(() => slow.response)

    await user.upload(screen.getByLabelText('Arquivo CSV'), csv('dois.csv'))
    slow.release()
    await settle()

    expect(screen.queryByRole('button', { name: 'Confirmar importação' })).not.toBeInTheDocument()
  })
})

describe('leitura do arquivo', () => {
  it('não deixa o botão travado se a conta mudar antes de o cabeçalho ser lido', async () => {
    let finishReading = () => {}
    vi.stubGlobal(
      'FileReader',
      class {
        result = 'date,title,amount\n'
        onload: (() => void) | null = null
        readAsText() {
          finishReading = () => this.onload?.()
        }
      },
    )
    mockApi({
      'GET /accounts': () => [card, { ...card, id: 'acc-2', name: 'Cartão Reserva' }],
      'GET /categories': () => categories,
      'GET /imports': () => [],
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('option', { name: /Nubank Cartão/ })
    await user.upload(screen.getByLabelText('Arquivo CSV'), new File(['x'], 'f.csv', { type: 'text/csv' }))

    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-2')
    await act(async () => finishReading())

    expect(screen.getByRole('button', { name: 'Gerar prévia' })).toBeEnabled()
    expect(screen.getByTestId('file-kind')).toBeInTheDocument()
  })
})
