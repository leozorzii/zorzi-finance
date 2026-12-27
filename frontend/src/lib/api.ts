/** Prefixo das rotas da API. No dev o Vite repassa /api para o FastAPI (ver vite.config.ts). */
export const API_BASE = '/api'

/** Erro de uma chamada à API, já com mensagem em pt-BR para mostrar ao usuário. */
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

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
 * Cada login ou troca de senha abre uma "época"; a resposta de um pedido feito antes não vale.
 */
let epoch = 0
let sessionLost: (() => void) | null = null

export const sessionEpoch = () => epoch

export function startSessionEpoch(): void {
  epoch += 1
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
    throw new ApiError(messageFromDetail(body, response.status), response.status)
  }
  return response
}

/** Baixa um arquivo da API (um link comum mostraria o JSON do erro se a sessão expirasse). */
export async function requestBlob(path: string): Promise<Blob> {
  return (await send(path)).blob()
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init)
  // 204 (excluir): deu certo e não há corpo para ler.
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** Requisição com corpo JSON. */
export function sendJson<T>(method: 'POST' | 'PUT' | 'PATCH', path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}
