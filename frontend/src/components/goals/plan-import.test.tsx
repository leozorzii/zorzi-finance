// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GoalsPage } from '@/pages/goals-page'
import { mockApi, type MockCall } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import type { Category, PlanImport, PlanPreview, PlanSplit } from '@/types/api'

const categories: Category[] = [
  { id: 'c1', name: 'Alimentação', color: 'tag-3', kind: 'expense', is_default: false },
  { id: 'c2', name: 'Lazer', color: 'tag-5', kind: 'expense', is_default: false },
  { id: 'c3', name: 'Renda', color: 'tag-2', kind: 'income', is_default: false },
]
const zero: PlanSplit = { limits: '0.00', saving: '0.00', skipped: '0.00', pending: '0.00', total: '0.00' }
const preview = (over: Partial<PlanPreview> = {}): PlanPreview => ({
  year: 2027,
  lines: [
    { row: 26, name: '3.2.1 SUPERMERCADO', group: 'ALIMENTAÇÃO', total: '1200.00' },
    { row: 71, name: '3.11.1 APORTES', group: 'RESERVA', total: '600.00' },
  ],
  months: [{ ...zero, month: '2027-01', pending: '150.00', total: '150.00' }],
  year_total: { ...zero, pending: '1800.00', total: '1800.00' },
  blocked_category_ids: ['c2'],
  saving_blocked: false,
  ...over,
})
const imported: PlanImport = {
  id: 'p1',
  filename: 'plano.xlsx',
  year: 2027,
  created_at: '2026-12-27T12:00:00Z',
  goals: 2,
}

const sentChoices = (call: MockCall) => JSON.parse(String((call.body as FormData).get('choices')))
/** Como o backend: em janeiro, R$ 100,00 da linha 26 e R$ 50,00 da linha 71, cada um no seu destino. */
const split = (call: MockCall) => {
  const part = { ...zero }
  for (const [row, value] of [['26', '100.00'], ['71', '50.00']]) {
    const to = sentChoices(call)[row]
    const key = !to ? 'pending' : to === 'saving' ? 'saving' : to === 'skip' ? 'skipped' : 'limits'
    part[key] = part[key] === '0.00' ? value : '150.00'
  }
  return preview({ months: [{ ...part, month: '2027-01', total: '150.00' }] })
}
const routes = (over: Record<string, (call: MockCall) => unknown> = {}) => ({
  'GET /goals': () => ({ month: '2026-12', goals: [] }),
  'GET /categories': () => categories,
  'GET /plan-imports': () => [],
  'POST /plan-imports/preview': split,
  'POST /plan-imports': () => imported,
  ...over,
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ')
const file = (name = 'plano.xlsx', content = 'conteúdo') => new File([content], name)

async function openWith(user: ReturnType<typeof userEvent.setup>, upload = file()) {
  renderApp(<GoalsPage />)
  await user.click(await screen.findByRole('button', { name: 'Importar plano anual' }))
  await user.upload(screen.getByLabelText('Planilha do plano (.xlsx)'), upload)
}

describe('importar plano anual', () => {
  it('mostra as linhas, o aviso de caixa e bloqueia o que já tem meta', async () => {
    mockApi(routes())
    const user = userEvent.setup()
    await openWith(user)

    const market = await screen.findByRole('combobox', { name: 'Destino de 3.2.1 SUPERMERCADO' })
    expect(market).toHaveValue('')
    expect(within(market).getByRole('option', { name: 'Lazer (já tem meta mensal)' })).toBeDisabled()
    expect(within(market).getByRole('option', { name: 'Alimentação' })).toBeEnabled()
    expect(within(market).queryByRole('option', { name: /Renda/ })).not.toBeInTheDocument()
    expect(screen.getByText(/as metas contam pela data da compra/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar metas' })).toBeDisabled()
  })

  it('só confirma com todas as linhas escolhidas, e envia as escolhas', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    await openWith(user)

    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'c1')
    // O resumo vem do backend, já com a escolha.
    const january = await screen.findByRole('row', { name: /janeiro/ })
    await vi.waitFor(() => expect(text(january)).toContain('R$ 100,00'))
    expect(screen.getByText('Falta escolher o destino de 1 linha.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar metas' })).toBeDisabled()

    await user.selectOptions(screen.getByRole('combobox', { name: /APORTES/ }), 'skip')
    const confirm = screen.getByRole('button', { name: 'Criar metas' })
    await vi.waitFor(() => expect(confirm).toBeEnabled())
    // Só libera com o resumo da última escolha: nada pode sobrar sem destino.
    expect(text(january)).toContain('De fora R$ 50,00')
    expect(text(january)).toContain('Sem destino R$ 0,00')
    await user.click(confirm)

    expect(await screen.findByText(/2 metas criadas com o plano de 2027/)).toBeInTheDocument()
    const post = calls.find((call) => call.method === 'POST' && call.url.endsWith('/plan-imports'))
    expect(sentChoices(post!)).toEqual({ '26': 'c1', '71': 'skip' })
    expect(screen.queryByRole('combobox', { name: /SUPERMERCADO/ })).not.toBeInTheDocument()
  })

  it('não deixa confirmar um plano inteiro de fora', async () => {
    mockApi(routes())
    const user = userEvent.setup()
    await openWith(user)

    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'skip')
    await user.selectOptions(screen.getByRole('combobox', { name: /APORTES/ }), 'skip')

    expect(screen.getByText('Escolha ao menos um limite ou aporte.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar metas' })).toBeDisabled()
  })

  it('trocar de arquivo descarta as escolhas', async () => {
    mockApi(routes())
    const user = userEvent.setup()
    await openWith(user)
    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'c1')

    await user.upload(screen.getByLabelText('Planilha do plano (.xlsx)'), file('outro.xlsx', 'outro'))

    expect(await screen.findByRole('combobox', { name: /SUPERMERCADO/ })).toHaveValue('')
  })

  it('fechar e abrir com outra planilha não mostra nada da anterior', async () => {
    const line = (name: string, total: string) => ({ row: 26, name, group: 'G', total })
    const fileName = (call: MockCall) => ((call.body as FormData).get('file') as File).name
    const plans: Record<string, PlanPreview> = {
      'a.xlsx': preview({ lines: [line('SUPERMERCADO', '800.00')], year_total: { ...zero, total: '800.00' } }),
      'b.xlsx': preview({ lines: [line('ALUGUEL', '1500.00')], year_total: { ...zero, total: '1500.00' } }),
    }
    mockApi(routes({ 'POST /plan-imports/preview': (call) => plans[fileName(call)] }))
    const user = userEvent.setup()
    await openWith(user, file('a.xlsx'))
    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'c1')

    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    await user.click(screen.getByRole('button', { name: 'Importar plano anual' }))
    await user.upload(screen.getByLabelText('Planilha do plano (.xlsx)'), file('b.xlsx'))

    await user.selectOptions(await screen.findByRole('combobox', { name: /ALUGUEL/ }), 'c1')
    await vi.waitFor(() =>
      expect(text(screen.getByRole('row', { name: /Total de 2027/ }))).toContain('R$ 1.500,00'),
    )
    expect(screen.queryByText('SUPERMERCADO')).not.toBeInTheDocument()
  })

  it('não deixa trocar de arquivo enquanto grava, e depois o campo volta vazio', async () => {
    let finish: (result: PlanImport) => void = () => {}
    mockApi(routes({ 'POST /plan-imports': () => new Promise<PlanImport>((resolve) => (finish = resolve)) }))
    const user = userEvent.setup()
    await openWith(user)
    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'c1')
    await user.selectOptions(screen.getByRole('combobox', { name: /APORTES/ }), 'skip')
    const confirm = screen.getByRole('button', { name: 'Criar metas' })
    await vi.waitFor(() => expect(confirm).toBeEnabled())
    await user.click(confirm)

    const input = () => screen.getByLabelText<HTMLInputElement>('Planilha do plano (.xlsx)')
    await vi.waitFor(() => expect(input()).toBeDisabled())
    finish(imported)

    expect(await screen.findByText(/2 metas criadas com o plano de 2027/)).toBeInTheDocument()
    expect(input()).toBeEnabled()
    expect(input().files).toHaveLength(0)
  })

  it('desfazer libera o destino mesmo com a prévia ainda chegando', async () => {
    let answerOld: (result: PlanPreview) => void = () => {}
    let undone = false
    mockApi(
      routes({
        'GET /plan-imports': () => (undone ? [] : [imported]),
        'DELETE /plan-imports/p1': () => {
          undone = true
          return { removed: 2, kept: 0 }
        },
        'POST /plan-imports/preview': () =>
          undone ? preview({ blocked_category_ids: [] }) : new Promise<PlanPreview>((resolve) => (answerOld = resolve)),
      }),
    )
    const user = userEvent.setup()
    await openWith(user)
    await user.click(await screen.findByRole('button', { name: 'Desfazer plano.xlsx' }))
    await user.click(screen.getByRole('button', { name: 'Sim, desfazer' }))
    await screen.findByText(/Plano desfeito/)
    answerOld(preview({ blocked_category_ids: ['c1'] }))

    const market = await screen.findByRole('combobox', { name: /SUPERMERCADO/ })
    await vi.waitFor(() => expect(within(market).getByRole('option', { name: 'Alimentação' })).toBeEnabled())
    expect(screen.queryByText('Planos importados')).not.toBeInTheDocument()
  })

  it('tenta de novo quando a prévia falha', async () => {
    let online = false
    mockApi(
      routes({
        'POST /plan-imports/preview': (call) =>
          online ? split(call) : new Response(JSON.stringify({ detail: 'Fora do ar.' }), { status: 503 }),
      }),
    )
    const user = userEvent.setup()
    await openWith(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('Fora do ar.')

    online = true
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByRole('combobox', { name: /SUPERMERCADO/ })).toBeInTheDocument()
  })

  it('não deixa confirmar um destino que passou a ter meta', async () => {
    let conflict = false
    mockApi(
      routes({
        'POST /plan-imports/preview': (call) =>
          conflict ? { ...split(call), blocked_category_ids: ['c1', 'c2'] } : split(call),
        'POST /plan-imports': () => {
          conflict = true
          return new Response(JSON.stringify({ detail: 'Um dos destinos já tem uma meta mensal.' }), { status: 409 })
        },
      }),
    )
    const user = userEvent.setup()
    await openWith(user)
    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'c1')
    await user.selectOptions(screen.getByRole('combobox', { name: /APORTES/ }), 'saving')
    const confirm = screen.getByRole('button', { name: 'Criar metas' })
    await vi.waitFor(() => expect(confirm).toBeEnabled())
    await user.click(confirm)

    expect(await screen.findByText(/Troque os destinos que já têm meta/)).toBeInTheDocument()
    expect(confirm).toBeDisabled()
  })

  it('mostra o erro da planilha e o conflito ao confirmar, sem perder as escolhas', async () => {
    const error = (status: number, detail: string) => () => new Response(JSON.stringify({ detail }), { status })
    mockApi(routes({ 'POST /plan-imports/preview': error(422, 'A célula F32 não tem um número.') }))
    const user = userEvent.setup()
    await openWith(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('A célula F32 não tem um número.')
    cleanup()

    mockApi(routes({ 'POST /plan-imports': error(409, 'Um dos destinos já tem uma meta mensal.') }))
    await openWith(user)
    await user.selectOptions(await screen.findByRole('combobox', { name: /SUPERMERCADO/ }), 'c1')
    await user.selectOptions(screen.getByRole('combobox', { name: /APORTES/ }), 'saving')
    const confirm = screen.getByRole('button', { name: 'Criar metas' })
    await vi.waitFor(() => expect(confirm).toBeEnabled())
    await user.click(confirm)
    expect(await screen.findByRole('alert')).toHaveTextContent('já tem uma meta mensal')
    expect(screen.getByRole('combobox', { name: /SUPERMERCADO/ })).toHaveValue('c1')
  })

  it('recusa arquivo grande sem chamar a API', async () => {
    const calls = mockApi(routes())
    const user = userEvent.setup()
    const big = file()
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 })
    await openWith(user, big)

    expect(await screen.findByRole('alert')).toHaveTextContent('Arquivo maior que 5 MB.')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('desfaz com confirmação e diz quantas metas ficaram', async () => {
    const calls = mockApi(
      routes({ 'GET /plan-imports': () => [imported], 'DELETE /plan-imports/p1': () => ({ removed: 1, kept: 1 }) }),
    )
    const user = userEvent.setup()
    renderApp(<GoalsPage />)
    await user.click(await screen.findByRole('button', { name: 'Importar plano anual' }))

    await user.click(await screen.findByRole('button', { name: 'Desfazer plano.xlsx' }))
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Sim, desfazer' }))

    expect(await screen.findByText('Plano desfeito: 1 meta apagada. 1 meta editada depois ficou.')).toBeInTheDocument()
  })
})
