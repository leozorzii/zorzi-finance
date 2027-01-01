// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { onlineManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { endSession, request, requestBlob, startSessionEpoch } from '@/lib/api'
import { PasswordPage } from '@/pages/password-page'
import * as queue from '@/lib/training-queue'
import * as store from '@/lib/training-store'
import { mockApi } from '@/test/fetch-mock'
import { draftWorkout, serverWorkout } from '@/test/training-fixture'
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

function renderGate(route = '/') {
  // O jsdom não tem `matchMedia`, que o tema claro/escuro usa.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[route]}>
          <AuthGate>
            <AccountMenu />
            <Secret />
            <PasswordPage />
          </AuthGate>
        </MemoryRouter>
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
  // O evento `offline` de um teste deixaria as consultas dos seguintes em pausa.
  onlineManager.setOnline(true)
  store.clearAll()
})

const down = () => new Response('{}', { status: 502 })
const unsent = () => store.saveDraft({ ...store.newRecord(draftWorkout()), changedSeq: 1 })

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
    const calls = mockApi({
      'GET /auth/me': () => (down ? new Response('', { status: 500 }) : me()),
      'GET /secret': () => ({ text: 'saldo' }),
    })
    const user = userEvent.setup()
    renderGate()

    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor falhou')
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument()
    // Antes da primeira confirmação, o app nem é montado.
    expect(calls.map((call) => call.url)).toEqual(['/api/auth/me'])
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

describe('a sessão acaba fora desta aba', () => {
  const data = { 'GET /secret': () => ({ text: 'saldo' }) }

  it('sair em outra aba limpa esta', async () => {
    mockApi({ 'GET /auth/me': me, ...data })
    const client = renderGate()
    await screen.findByText('saldo')

    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'zf-logout', newValue: '1' })))

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByText('saldo')).not.toBeInTheDocument()
    expect(client.getQueryCache().getAll()).toEqual([])
  })

  it('sair avisa as outras abas', async () => {
    localStorage.clear()
    mockApi({ 'GET /auth/me': me, ...data, 'POST /auth/logout': () => new Response(null, { status: 204 }) })
    const user = userEvent.setup()
    renderGate()
    await screen.findByText('saldo')

    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))

    await screen.findByRole('button', { name: 'Entrar' })
    expect(localStorage.getItem('zf-logout')).not.toBeNull()
  })

  it('a expiração é percebida mesmo sem ninguém mexer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let expired = false
    mockApi({ 'GET /auth/me': () => (expired ? unauthorized() : me()), ...data })
    renderGate()
    await screen.findByText('saldo')

    expired = true
    await act(() => vi.advanceTimersByTimeAsync(60_000))

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    vi.useRealTimers()
  })
})

describe('quando não dá para conferir a sessão', () => {
  const failures = {
    'sem rede': () => Promise.reject(new TypeError('offline')),
    'erro 500': () => new Response('', { status: 500 }),
  }

  /** Abre o app e devolve um jeito de fazer a conferência falhar e voltar. */
  async function openWithSwitch(failure: () => unknown = failures['sem rede']) {
    const session = { broken: false, expired: false }
    const calls = mockApi({
      'GET /auth/me': () => (session.expired ? unauthorized() : session.broken ? failure() : me()),
      'GET /secret': () => ({ text: 'saldo' }),
    })
    const user = userEvent.setup()
    const client = renderGate()
    await screen.findByText('saldo')
    const recheck = () => act(() => void window.dispatchEvent(new Event('focus')))
    return { session, calls, user, client, recheck }
  }

  it.each(Object.entries(failures))(
    'com %s, esconde os dados sem perder o formulário pela metade',
    async (_name, failure) => {
      const { session, user, recheck } = await openWithSwitch(failure)
      await user.type(screen.getByLabelText('Senha atual'), 'pela metade')

      session.broken = true
      recheck()

      expect(await screen.findByRole('alert')).toBeInTheDocument()
      // Escondidos da vista, do teclado e do leitor de tela.
      expect(screen.getByText('saldo')).not.toBeVisible()
      expect(screen.getByText('saldo').closest('[inert]')).not.toBeNull()
      expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Tentar de novo' })).toHaveFocus()

      session.broken = false
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))

      await waitFor(() => expect(screen.getByText('saldo')).toBeVisible())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Senha atual')).toHaveValue('pela metade')
    },
  )

  it('devolve o foco ao campo quando a tela volta', async () => {
    const { session, user, recheck } = await openWithSwitch()
    await user.click(screen.getByLabelText('Senha nova'))

    session.broken = true
    recheck()
    await screen.findByRole('alert')
    session.broken = false
    recheck()

    await waitFor(() => expect(screen.getByLabelText('Senha nova')).toHaveFocus())
  })

  it.each([
    ['um 401', (session: { expired: boolean }) => {
      session.expired = true
      act(() => void window.dispatchEvent(new Event('focus')))
    }],
    ['sair em outra aba', () => {
      act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'zf-logout', newValue: '1' })))
    }],
  ])('com a tela escondida, %s ainda limpa tudo', async (_name, end) => {
    const { session, client, recheck } = await openWithSwitch()
    session.broken = true
    recheck()
    await screen.findByRole('alert')

    end(session)

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByText('saldo')).not.toBeInTheDocument()
    expect(client.getQueryCache().getAll()).toEqual([])
  })
})

describe('respostas de uma sessão encerrada', () => {
  it.each([
    ['dados', () => request('/late')],
    ['download', () => requestBlob('/late')],
  ])('descarta %s que chegam depois de sair', async (_name, ask) => {
    let answer: (response: Response) => void = () => {}
    mockApi({ 'GET /late': () => new Promise<Response>((resolve) => (answer = resolve)) })
    const pending = ask()

    endSession()
    answer(new Response('{}', { status: 200 }))

    await expect(pending).rejects.toThrow('Sessão encerrada')
  })

  it('trocar a senha não descarta o que já estava a caminho', async () => {
    mockApi({ 'GET /late': () => ({ ok: true }) })
    const pending = request('/late')

    startSessionEpoch()

    await expect(pending).resolves.toEqual({ ok: true })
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

  it('não deixa sair enquanto a senha está sendo trocada', async () => {
    mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/password': () => new Promise<Response>(() => {}),
    })
    const user = userEvent.setup()
    renderGate()

    await fill(user, 'outra frase comprida', 'outra frase comprida')
    await user.click(screen.getByRole('button', { name: 'Minha conta' }))

    expect(screen.getByRole('button', { name: 'Sair' })).toBeDisabled()
  })

  it('não confere a sessão no meio da troca, quando o cookie está mudando', async () => {
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/password': () => new Promise<Response>(() => {}),
    })
    const user = userEvent.setup()
    renderGate()
    await fill(user, 'outra frase comprida', 'outra frase comprida')
    const before = calls.filter((call) => call.url === '/api/auth/me').length

    act(() => void window.dispatchEvent(new Event('focus')))

    expect(calls.filter((call) => call.url === '/api/auth/me')).toHaveLength(before)
  })

  it('se a sessão acabar antes de a troca terminar, encerra a sessão que a troca abriu', async () => {
    let answer: (response: Response) => void = () => {}
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/password': () => new Promise<Response>((resolve) => (answer = resolve)),
      'POST /auth/logout': () => new Response(null, { status: 204 }),
    })
    const user = userEvent.setup()
    renderGate()
    await fill(user, 'outra frase comprida', 'outra frase comprida')

    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'zf-logout', newValue: '1' })))
    await act(async () => answer(new Response(JSON.stringify(me()), { status: 200 })))

    await waitFor(() => expect(calls.some((call) => call.url === '/api/auth/logout')).toBe(true))
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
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

  it('ficar offline no meio da troca esconde na hora, e a tela volta quando a troca termina', async () => {
    let answer: (response: Response) => void = () => {}
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/password': () => new Promise<Response>((resolve) => (answer = resolve)),
    })
    const user = userEvent.setup()
    renderGate()
    await fill(user, 'outra frase comprida', 'outra frase comprida')
    const checks = () => calls.filter((call) => call.url === '/api/auth/me').length
    const before = checks()

    act(() => void window.dispatchEvent(new Event('offline')))

    expect(screen.getByText('saldo')).not.toBeVisible()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeDisabled()
    expect(checks()).toBe(before)

    await act(async () => answer(new Response(JSON.stringify(me()), { status: 200 })))

    await waitFor(() => expect(screen.getByText('saldo')).toBeVisible())
    expect(screen.getByText(/Senha trocada/)).toBeInTheDocument()
  })

  it('se a troca falhar sem rede, a tela continua escondida', async () => {
    let offline = false
    mockApi({
      'GET /auth/me': () => (offline ? Promise.reject(new TypeError('offline')) : me()),
      'GET /secret': () => ({ text: 'saldo' }),
      'POST /auth/password': () => {
        offline = true
        return Promise.reject(new TypeError('offline'))
      },
    })
    const user = userEvent.setup()
    renderGate()

    await fill(user, 'outra frase comprida', 'outra frase comprida')

    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    expect(screen.getByText('saldo')).not.toBeVisible()
    expect(screen.getByLabelText('Senha nova')).toHaveValue('outra frase comprida')
  })
})

describe('AuthGate com treinos', () => {
  /** Abre com sessão e depois o servidor para de responder. */
  async function lose(route: string) {
    let up = true
    mockApi({ 'GET /auth/me': () => (up ? me() : down()), 'GET /secret': () => ({ text: 'saldo' }) })
    renderGate(route)
    await screen.findByText('saldo')
    up = false
    await act(async () => void window.dispatchEvent(new Event('online')))
  }

  it('em /treinos a tela continua visível sem o servidor', async () => {
    await lose('/treinos')
    await waitFor(() => expect(screen.getByText('saldo')).toBeVisible())
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument()
  })

  it('o aviso sai assim que um treino é enviado, sem esperar o próximo minuto', async () => {
    let up = true
    const calls = mockApi({
      'GET /auth/me': () => (up ? me() : down()),
      'GET /secret': () => ({ text: 'saldo' }),
      'PUT /workouts/w1': () => serverWorkout({ version: 1 }),
    })
    renderGate('/treinos')
    await screen.findByText('saldo')
    up = false
    await act(async () => void window.dispatchEvent(new Event('online')))
    up = true
    const before = calls.filter((c) => c.url.endsWith('/auth/me')).length
    unsent()

    await act(() => queue.flush())

    expect(calls.filter((c) => c.url.endsWith('/auth/me'))).toHaveLength(before + 1)
  })

  it('nas outras rotas os dados são escondidos, com o caminho para os treinos', async () => {
    await lose('/metas')
    await waitFor(() => expect(screen.getByText('saldo')).not.toBeVisible())
    expect(screen.getByRole('link', { name: 'Registrar treino sem o servidor' })).toBeInTheDocument()
  })

  it('um 401 leva ao login e não apaga o rascunho', async () => {
    unsent()
    mockApi({ 'GET /auth/me': unauthorized })
    renderGate('/treinos')
    await screen.findByRole('button', { name: 'Entrar' })
    expect(store.listDrafts()).toHaveLength(1)
  })

  it('sair com treino não enviado avisa antes e só apaga depois do logout', async () => {
    unsent()
    mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'PUT /workouts/w1': down,
      'POST /auth/logout': () => new Response(null, { status: 204 }),
    })
    const user = userEvent.setup()
    renderGate()
    await screen.findByText('saldo')

    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(await screen.findByText('Há 1 treino não enviado. Sair apaga.')).toBeInTheDocument()
    expect(queue.unsentCount()).toBe(1)
    await user.click(screen.getByRole('button', { name: 'Sair e apagar' }))

    await screen.findByRole('button', { name: 'Entrar' })
    expect(store.listDrafts()).toEqual([])
  })
})

describe('aparelho de confiança', () => {
  it.each([
    ['sem marcar', false],
    ['marcando a caixa', true],
  ])('%s, o login manda a escolha', async (_, trusted) => {
    const calls = mockApi({ 'GET /auth/me': unauthorized, 'POST /auth/login': me, 'GET /secret': () => ({ text: 'x' }) })
    const user = userEvent.setup()
    renderGate()
    const box = await screen.findByRole('checkbox', { name: 'Confiar neste aparelho por 30 dias' })
    expect(box).not.toBeChecked()

    if (trusted) await user.click(box)
    await fillLogin(user)
    await screen.findByRole('button', { name: 'Minha conta' })

    const login = calls.find((call) => call.url === '/api/auth/login')!
    expect(JSON.parse(login.body as string).trusted_device).toBe(trusted)
  })

  function signedIn() {
    return mockApi({
      'GET /auth/me': me,
      'GET /secret': () => ({ text: 'saldo' }),
      'PUT /workouts/w1': down,
      'POST /auth/logout-all': () => new Response(null, { status: 204 }),
    })
  }

  const everywhere = { name: 'Sair de todos os aparelhos' }

  it('sair de todos os aparelhos pede confirmação e volta ao login', async () => {
    const calls = signedIn()
    const sent = () => calls.some((call) => call.url === '/api/auth/logout-all')
    const user = userEvent.setup()
    const client = renderGate()
    await screen.findByText('saldo')

    await user.click(screen.getByRole('button', everywhere))
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(sent()).toBe(false)

    await user.click(screen.getByRole('button', everywhere))
    await user.click(await screen.findByRole('button', { name: 'Sair de todos' }))

    await screen.findByRole('button', { name: 'Entrar' })
    expect(sent()).toBe(true)
    expect(client.getQueryCache().getAll()).toEqual([])
  })

  it('sair de todos os aparelhos avisa do treino não enviado antes de apagar', async () => {
    unsent()
    signedIn()
    const user = userEvent.setup()
    renderGate()
    await screen.findByText('saldo')

    await user.click(screen.getByRole('button', everywhere))
    expect(await screen.findByText(/Há 1 treino não enviado neste aparelho/)).toBeInTheDocument()
    expect(store.listDrafts()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Sair de todos' }))

    await screen.findByRole('button', { name: 'Entrar' })
    expect(store.listDrafts()).toEqual([])
  })
})

