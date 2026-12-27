import { vi } from 'vitest'

export interface MockCall {
  url: string
  method: string
  body: BodyInit | null | undefined
}

type Handler = (call: MockCall) => unknown

/**
 * Troca o `fetch` global por uma tabela de rotas. A chave é "MÉTODO /caminho" (sem o prefixo /api
 * e sem query string); o valor devolve o JSON da resposta ou uma `Response` pronta (para erros).
 */
export function mockApi(routes: Record<string, Handler>) {
  const calls: MockCall[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const call = { url, method, body: init?.body }
      calls.push(call)
      const path = url.replace(/^\/api/, '').split('?')[0]
      const handler = routes[`${method} ${path}`]
      if (!handler) return new Response(JSON.stringify({ detail: `sem mock: ${method} ${path}` }), { status: 500 })
      const result = await handler(call) // o handler pode devolver uma Promise (resposta atrasada)
      return result instanceof Response ? result : new Response(JSON.stringify(result), { status: 200 })
    }),
  )
  return calls
}
