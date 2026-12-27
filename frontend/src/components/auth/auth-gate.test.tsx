// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from '@/lib/api'
import { PasswordPage } from '@/pages/password-page'
import { mockApi } from '@/test/fetch-mock'
import { ThemeProvider } from '@/theme/theme-provider'
import { AccountMenu } from './account-menu'
import { AuthGate } from './auth-gate'

const unauthorized = () => new Response(JSON.stringify({ detail: 'Sessão ausente.' }), { status: 401 })
const me = () => ({ username: 'dona' })

/** Uma tela qualquer, com dados em cache. */
function Secret() {
  const query = useQuery({ queryKey: ['secret'], queryFn: () => request<{ text: string }>('/secret') })
  return (
    <>
      <p>{query.data?.text}</p>
      <button type="button" onClick={() => void query.refetch()}>
        Atualizar
      </button>
    </>
  )
}

function renderGate() {
  // O jsdom não tem `matchMedia`, que o tema claro/escuro usa.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <AuthGate>
          <MemoryRouter>
            <AccountMenu />
            <Secret />
            <PasswordPage />
          </MemoryRouter>
        </AuthGate>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return client
}

async function fillLogin(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Usuário'), 'dona')
  await user.type(screen.getByLabelText('Senha'), 'uma frase secreta')
  await user.click(screen.getByRole('button', { name: 'Entrar' }))
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AuthGate', () => {
  it('sem sessão mostra só o login, e entrar abre o app', async () => {
    const calls = mockApi({
      'GET /auth/me': unauthorized,
      'POST /auth/login': me,
      'GET /secret': () => ({ text: 'saldo' }),
    })
    const user = userEvent.setup()
    renderGate()

    await screen.findByRole('button', { name: 'Entrar' })
    expect(calls.map((call) => call.url)).toEqual(['/api/auth/me'])
    await fillLogin(user)

    expect(await screen.findByText('saldo')).toBeInTheDocument()
  })

  it('senha errada fica na tela de login com a mensagem da API', async () => {
    mockApi({
      'GET /auth/me': unauthorized,
      'POST /auth/login': () =>
        new Response(JSON.stringify({ detail: 'Usuário ou senha incorretos.' }), { status: 401 }),
    })
    const user = userEvent.setup()
    renderGate()

    await fillLogin(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Usuário ou senha incorretos.')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
  })

  it('um 401 em qualquer chamada apaga o cache e volta ao login', async () => {
    let expired = false
    mockApi({ 'GET /auth/me': me, 'GET /secret': () => (expired ? unauthorized() : { text: 'saldo' }) })
    const user = userEvent.setup()
    const client = renderGate()
    await screen.findByText('saldo')

    expired = true
    await user.click(screen.getByRole('button', { name: 'Atualizar' }))

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByText('saldo')).not.toBeInTheDocument()
    expect(client.getQueryCache().getAll()).toEqual([])
  })

  it('confere a sessão ao voltar o foco', async () => {
    let expired = false
    mockApi({ 'GET /auth/me': () => (expired ? unauthorized() : me()), 'GET /secret': () => ({ text: 'saldo' }) })
    const client = renderGate()
    await screen.findByText('saldo')

    expired = true
    act(() => void window.dispatchEvent(new Event('focus')))

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(client.getQueryCache().getAll()).toEqual([])
  })

  it('sair encerra a sessão e apaga o cache', async () => {
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/logout': () => new Response(null, { status: 204 }),
    })
    const user = userEvent.setup()
    const client = renderGate()
    await screen.findByText('saldo')

    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST' && call.url === '/api/auth/logout')).toBe(true)
    expect(client.getQueryCache().getAll()).toEqual([])
  })

  it('servidor fora do ar não é tratado como sessão encerrada', async () => {
    let down = true
    mockApi({
      'GET /auth/me': () => (down ? new Response('', { status: 500 }) : me()),
      'GET /secret': () => ({ text: 'saldo' }),
    })
    const user = userEvent.setup()
    renderGate()

    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor falhou')
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument()
    down = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByText('saldo')).toBeInTheDocument()
  })

  it('um 401 atrasado, de antes do login atual, não derruba a sessão nova', async () => {
    let answerOld: (response: Response) => void = () => {}
    mockApi({
      'GET /auth/me': unauthorized,
      'POST /auth/login': me,
      'GET /old': () => new Promise<Response>((resolve) => (answerOld = resolve)),
      'GET /secret': () => ({ text: 'saldo' }),
    })
    const user = userEvent.setup()
    renderGate()
    await screen.findByRole('button', { name: 'Entrar' })
    const old = request('/old').catch(() => {})
    await fillLogin(user)
    await screen.findByText('saldo')

    await act(async () => {
      answerOld(unauthorized())
      await old
    })

    expect(screen.getByText('saldo')).toBeInTheDocument()
  })
})

describe('trocar a senha', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, next: string, again: string) {
    await user.type(await screen.findByLabelText('Senha atual'), 'uma frase secreta')
    await user.type(screen.getByLabelText('Senha nova'), next)
    await user.type(screen.getByLabelText('Repita a senha nova'), again)
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))
  }

  it('manda a atual e a nova, e limpa o formulário', async () => {
    const calls = mockApi({ 'GET /auth/me': me, 'GET /secret': () => ({ text: 'saldo' }), 'POST /auth/password': me })
    const user = userEvent.setup()
    renderGate()

    await fill(user, 'outra frase comprida', 'outra frase comprida')

    expect(await screen.findByText(/Senha trocada/)).toBeInTheDocument()
    expect(screen.getByLabelText('Senha atual')).toHaveValue('')
    const sent = calls.find((call) => call.url === '/api/auth/password')!
    expect(JSON.parse(String(sent.body))).toEqual({
      current_password: 'uma frase secreta',
      new_password: 'outra frase comprida',
    })
  })

  it('não envia se as duas senhas novas forem diferentes', async () => {
    const calls = mockApi({ 'GET /auth/me': me, 'GET /secret': () => ({ text: 'saldo' }) })
    const user = userEvent.setup()
    renderGate()

    await fill(user, 'outra frase comprida', 'outra frase diferente')

    expect(await screen.findByRole('alert')).toHaveTextContent('As senhas novas não são iguais.')
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(false))
  })

  it('senha atual errada (403) mostra o erro sem sair', async () => {
    mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/password': () => new Response(JSON.stringify({ detail: 'Senha atual incorreta.' }), { status: 403 }),
    })
    const user = userEvent.setup()
    renderGate()

    await fill(user, 'outra frase comprida', 'outra frase comprida')

    expect(await screen.findByRole('alert')).toHaveTextContent('Senha atual incorreta.')
    expect(screen.getByText('saldo')).toBeInTheDocument()
  })
})
