// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import type { ImportPreview, ImportPreviewRow } from '@/types/api'
import { ImportPage } from './import-page'

const card = { id: 'acc-1', name: 'Nubank Cartão', type: 'credit_card', closing_day: 5, due_day: 12, institution: 'nubank' }
const checking = { id: 'acc-2', name: 'Nubank Conta', type: 'checking', closing_day: null, due_day: null, institution: 'nubank' }
const categories = [
  { id: 'cat-out', name: 'Outros', color: 'neutral', kind: 'expense' },
  { id: 'cat-app', name: 'Transporte por app', color: 'tag-1', kind: 'expense' },
  { id: 'cat-transfer', name: 'Transferência interna', color: 'tag-8', kind: 'transfer' },
  { id: 'cat-income', name: 'Renda', color: 'tag-2', kind: 'income' },
]
const STATEMENT_HEADER = 'Data,Valor,Identificador,Descrição\n01/11/2026,-9.00,abc,Compra no débito - X\n'
const CARD_HEADER = 'date,title,amount\n'

function row(partial: Partial<ImportPreviewRow>): ImportPreviewRow {
  return {
    index: 0,
    date: '2026-11-02',
    effective_date: '2026-11-02',
    description: '',
    original_title: '',
    bank_type: 'Compra no débito',
    amount: '-10.00',
    type: 'debit',
    installment_number: null,
    total_installments: null,
    is_bill_payment: false,
    category_id: 'cat-out',
    status: 'new',
    ...partial,
  }
}

const preview: ImportPreview = {
  format: 'nubank_statement',
  account_id: 'acc-2',
  new_count: 4,
  duplicate_count: 0,
  rows: [
    row({
      index: 0,
      description: '99 TECNOLOGIA LTDA - 29.055.412/4031-93 - 99PAY IP S.A. (0769) Agência: 1 Conta: 39554771-3',
      bank_type: 'Transferência enviada pelo Pix',
      amount: '-12.72',
      category_id: 'cat-app',
    }),
    row({
      index: 1,
      description: 'FARMACIA BEM ESTAR 12',
      amount: '-23.17',
    }),
    row({
      index: 2,
      description: '',
      original_title: 'Pagamento de fatura',
      bank_type: 'Pagamento de fatura',
      amount: '-794.63',
      is_bill_payment: true,
      category_id: 'cat-transfer',
    }),
    row({
      index: 3,
      description: 'ORION SISTEMAS E SERV - 43.767.677/5761-72 - BANCO INTER (0077)',
      bank_type: 'Transferência recebida pelo Pix',
      amount: '717.35',
      type: 'credit',
      category_id: 'cat-income',
    }),
  ],
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ImportPage />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function openStatementPreview() {
  mockApi({
    'GET /accounts': () => [card, checking],
    'GET /categories': () => categories,
    'GET /imports': () => [],
    'POST /imports/preview': () => preview,
  })
  const user = userEvent.setup()
  renderPage()
  await screen.findByRole('option', { name: /Nubank Conta/ })
  await user.upload(screen.getByLabelText('Arquivo CSV'), new File([STATEMENT_HEADER], 'extrato.csv', { type: 'text/csv' }))
  await screen.findByText('Arquivo reconhecido: extrato da conta corrente.')
  await user.click(screen.getByRole('button', { name: 'Gerar prévia' }))
  await screen.findByLabelText('Buscar lançamento')
  return user
}

const dataRows = () => screen.getAllByRole('row').length - 1 // sem a linha de cabeçalho

describe('prévia: nomes legíveis, busca e filtros', () => {
  it('mostra um nome legível para cada lançamento e guarda o original no tooltip', async () => {
    await openStatementPreview()

    const name = screen.getByText('99 TECNOLOGIA LTDA')
    expect(name.getAttribute('title')).toContain('29.055.412/4031-93')
    expect(screen.getByText('Transferência enviada pelo Pix')).toBeInTheDocument()
    // Sem descrição do banco, o nome é o tipo do lançamento (nada fica sem nome).
    expect(screen.getByText('Pagamento de fatura', { selector: 'span.italic' })).toBeInTheDocument()
    expect(screen.queryByText('Revisar')).not.toBeInTheDocument()
  })

  it('busca por nome, tipo, categoria (sem acento) e valor, e limpa os filtros', async () => {
    const user = await openStatementPreview()
    const search = screen.getByLabelText('Buscar lançamento')
    expect(dataRows()).toBe(4)
    expect(screen.getByText(/4 lançamentos/)).toHaveTextContent('Entradas R$ 717,35')

    await user.type(search, 'farmácia')
    expect(dataRows()).toBe(1)
    expect(screen.getByText(/Mostrando/)).toHaveTextContent('Mostrando 1 de 4')

    await user.clear(search)
    await user.type(search, 'pagamento de fatura')
    expect(dataRows()).toBe(1)

    await user.clear(search)
    await user.type(search, 'transferencia interna')
    expect(dataRows()).toBe(1)

    await user.clear(search)
    await user.type(search, '12,72')
    expect(dataRows()).toBe(1)

    await user.clear(search)
    await user.type(search, 'zzz')
    expect(screen.getByText('Nenhum lançamento encontrado para esse filtro.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(dataRows()).toBe(4)
  })

  it('não acha lançamentos por números de CNPJ, CPF ou conta', async () => {
    const user = await openStatementPreview()
    const search = screen.getByLabelText('Buscar lançamento')

    await user.type(search, '29.055.412') // CNPJ que só existe no texto original
    expect(screen.getByText('Nenhum lançamento encontrado para esse filtro.')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, '39554771') // número da conta no texto original
    expect(screen.getByText('Nenhum lançamento encontrado para esse filtro.')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, '99pay') // o nome do banco do Pix continua buscável
    expect(dataRows()).toBe(1)
  })

  it('filtra por categoria e por movimento', async () => {
    const user = await openStatementPreview()

    await user.selectOptions(screen.getByLabelText('Categoria'), 'cat-income')
    expect(dataRows()).toBe(1)
    await user.selectOptions(screen.getByLabelText('Categoria'), '')

    await user.selectOptions(screen.getByLabelText('Movimento'), 'in')
    expect(dataRows()).toBe(1)
    expect(screen.getByText(/Mostrando/)).toHaveTextContent('Saídas R$ 0,00')

    await user.selectOptions(screen.getByLabelText('Movimento'), 'out')
    expect(dataRows()).toBe(3)
  })

  it('pinta cada categoria com o token do tema, sem cor solta', async () => {
    await openStatementPreview()

    const transfer = screen.getByText('Transferência interna', { selector: 'span' })
    expect(transfer.getAttribute('style')).toContain('var(--tag-8)')
    const chip = screen.getByLabelText('Categoria de 99 TECNOLOGIA LTDA')
    expect(chip.getAttribute('style')).toContain('var(--tag-1)')
    const neutral = screen.getByLabelText('Categoria de FARMACIA BEM ESTAR 12').closest('div') as HTMLElement
    expect(neutral.className).toContain('bg-secondary')
    for (const element of [transfer, chip]) expect(element.getAttribute('style')).not.toMatch(/#[0-9a-f]{3,6}/i)
  })
})

describe('conta sugerida pelo tipo do arquivo', () => {
  it('sugere a conta certa e avisa quando a escolha não combina', async () => {
    mockApi({
      'GET /accounts': () => [card, checking],
      'GET /categories': () => categories,
      'GET /imports': () => [],
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('option', { name: /Nubank Conta/ })
    expect(screen.getByLabelText('Conta')).toHaveValue('acc-1') // sem arquivo, vale a primeira

    await user.upload(screen.getByLabelText('Arquivo CSV'), new File([STATEMENT_HEADER], 'extrato.csv', { type: 'text/csv' }))
    expect(await screen.findByText('Arquivo reconhecido: extrato da conta corrente.')).toBeInTheDocument()
    expect(screen.getByLabelText('Conta')).toHaveValue('acc-2')
    expect(screen.getByRole('button', { name: 'Gerar prévia' })).toBeEnabled()

    await user.selectOptions(screen.getByLabelText('Conta'), 'acc-1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha uma conta corrente')
    expect(screen.getByRole('button', { name: 'Gerar prévia' })).toBeDisabled()
  })

  it('volta ao cartão quando o arquivo é uma fatura', async () => {
    mockApi({
      'GET /accounts': () => [checking, card],
      'GET /categories': () => categories,
      'GET /imports': () => [],
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('option', { name: /Nubank Cartão/ })

    await user.upload(screen.getByLabelText('Arquivo CSV'), new File([CARD_HEADER], 'fatura.csv', { type: 'text/csv' }))

    expect(await screen.findByText('Arquivo reconhecido: fatura do cartão.')).toBeInTheDocument()
    expect(screen.getByLabelText('Conta')).toHaveValue('acc-1')
  })

  it('avisa quando não existe conta do tipo do arquivo', async () => {
    mockApi({
      'GET /accounts': () => [card],
      'GET /categories': () => categories,
      'GET /imports': () => [],
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('option', { name: /Nubank Cartão/ })

    await user.upload(screen.getByLabelText('Arquivo CSV'), new File([STATEMENT_HEADER], 'extrato.csv', { type: 'text/csv' }))

    expect(await screen.findByText(/não há conta corrente cadastrada/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gerar prévia' })).toBeDisabled()
  })
})
