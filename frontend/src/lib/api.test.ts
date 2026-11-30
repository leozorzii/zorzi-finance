import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, messageFromDetail, request } from './api'
import { transactionsQuery } from './api-client'

describe('messageFromDetail', () => {
  it('usa a string de detail do backend', () => {
    expect(messageFromDetail({ detail: 'Conta não encontrada.' }, 404)).toBe('Conta não encontrada.')
  })

  it('resume erro de validação em lista', () => {
    expect(messageFromDetail({ detail: [{ msg: 'x' }] }, 422)).toBe('Dados inválidos na requisição.')
  })

  it('usa mensagem genérica para 500 sem corpo', () => {
    expect(messageFromDetail(null, 500)).toContain('servidor')
  })
})

describe('request', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lança ApiError com a mensagem do backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Arquivo maior que 5 MB.' }), { status: 413 })),
    )
    await expect(request('/imports')).rejects.toMatchObject({
      name: 'ApiError',
      status: 413,
      message: 'Arquivo maior que 5 MB.',
    })
  })

  it('lança ApiError quando o servidor está fora do ar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')))
    await expect(request('/accounts')).rejects.toBeInstanceOf(ApiError)
  })
})

describe('transactionsQuery', () => {
  it('omite filtros vazios e inclui paginação', () => {
    expect(transactionsQuery({ limit: 50, offset: 0 })).toBe('limit=50&offset=0')
  })

  it('inclui conta, categoria e intervalo', () => {
    const query = transactionsQuery({
      accountId: 'a1',
      categoryId: 'c1',
      dateFrom: '2026-03-01',
      dateTo: '2026-03-31',
      limit: 50,
      offset: 50,
    })
    expect(query).toBe('account_id=a1&category_id=c1&date_from=2026-03-01&date_to=2026-03-31&limit=50&offset=50')
  })
})
