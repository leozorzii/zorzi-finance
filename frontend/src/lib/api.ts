/** Prefixo das rotas da API. No dev o Vite repassa /api para o FastAPI (ver vite.config.ts). */
export const API_BASE = '/api'

/** Erro de uma chamada à API, já com mensagem em pt-BR para mostrar ao usuário. */
export class ApiError extends Error {
  readonly status: number
  /** O corpo da resposta, quando a tela precisa de mais do que a mensagem. */
  readonly body: unknown

  constructor(message: string, status: number, body: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

/** Tempo limite dos pedidos que não podem ficar pendurados (treinos e a conferência da sessão). */
export const REQUEST_TIMEOUT_MS = 8_000

type Init = RequestInit & { timeoutMs?: number }

/**
 * Extrai uma mensagem legível do corpo de erro do FastAPI.
 * `detail` é uma string (nossos erros) ou uma lista (validação 422 do Pydantic).
 */
export function messageFromDetail(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return 'Dados inválidos na requisição.'
  }
  return status >= 500
    ? 'O servidor falhou ao processar o pedido. Tente novamente.'
    : 'Não foi possível concluir o pedido.'
}

/*
 * Sessão: um 401 de qualquer chamada avisa o app, que apaga os dados em cache e mostra o login.
 * Cada login ou troca de senha abre uma "época": o 401 de um pedido feito antes não vale.
 * Já quando a sessão acaba, nem as respostas de sucesso que ainda estavam a caminho são usadas.
 */
let epoch = 0
let ended = 0
let sessionLost: (() => void) | null = null

export const sessionEpoch = () => epoch

export function startSessionEpoch(): void {
  epoch += 1
}

export function endSession(): void {
  epoch += 1
  ended += 1
}

/** A resposta chegou depois de a sessão acabar (o servidor pode ter feito o que foi pedido). */
export class SessionEndedError extends ApiError {
  constructor() {
    super('Sessão encerrada.', 401)
  }
}

export function onSessionLost(handler: () => void): () => void {
  sessionLost = handler
  return () => {
    if (sessionLost === handler) sessionLost = null
  }
}

/** Faz o pedido e transforma qualquer falha em `ApiError`. */
async function send(path: string, init?: RequestInit): Promise<Response> {
  const startedIn = epoch
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, init)
  } catch {
    throw new ApiError('Não foi possível falar com o servidor. Ele está ligado?', 0)
  }
  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      // corpo vazio ou não-JSON: cai na mensagem padrão
    }
    // No login, 401 é "usuário ou senha errados", e não uma sessão encerrada.
    if (response.status === 401 && path !== '/auth/login' && startedIn === epoch) sessionLost?.()
    throw new ApiError(messageFromDetail(body, response.status), response.status, body)
  }
  return response
}

/** Baixa um arquivo da API (um link comum mostraria o JSON do erro se a sessão expirasse). */
export async function requestBlob(path: string): Promise<Blob> {
  return inSameSession(async () => (await send(path)).blob())
}

async function inSameSession<T>(read: () => Promise<T>): Promise<T> {
  const startedIn = ended
  const result = await read()
  if (startedIn !== ended) throw new SessionEndedError()
  return result
}

export async function request<T>(path: string, init: Init = {}): Promise<T> {
  const { timeoutMs, ...options } = init
  const controller = new AbortController()
  // Cobre também a leitura do corpo.
  const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : undefined
  try {
    return await inSameSession(async () => {
      const response = await send(path, timeoutMs ? { ...options, signal: controller.signal } : init)
      // 204 (excluir): deu certo e não há corpo para ler.
      if (response.status === 204) return undefined as T
      return (await response.json()) as T
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Requisição com corpo JSON. */
export function sendJson<T>(method: 'POST' | 'PUT' | 'PATCH', path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}
