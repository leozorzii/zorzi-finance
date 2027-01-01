import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { clientAddress, SECURITY_HEADERS } from './preview-server.ts'

const nginx = readFileSync(path.resolve(import.meta.dirname, 'nginx.conf'), 'utf-8')

describe('vite preview', () => {
  it('manda os mesmos cabeçalhos de segurança do nginx do contêiner', () => {
    const fromNginx = Object.fromEntries(
      [...nginx.matchAll(/add_header (\S+) (?:"([^"]*)"|(\S+)) always;/g)].map((m) => [m[1], m[2] ?? m[3]]),
    )

    expect(Object.keys(fromNginx)).toContain('Content-Security-Policy')
    expect(SECURITY_HEADERS).toEqual(fromNginx)
  })

  it.each([
    // Pelo `tailscale serve`, que liga neste computador e diz de qual aparelho veio o pedido.
    ['127.0.0.1', '100.64.0.7', '100.64.0.7'],
    ['::1', '100.64.0.7', '100.64.0.7'],
    ['::ffff:127.0.0.1', '100.64.0.7', '100.64.0.7'],
    // Vale o último da lista: é o que o proxy mais próximo escreveu.
    ['127.0.0.1', '203.0.113.9, 100.64.0.7', '100.64.0.7'],
    // Direto no navegador deste computador.
    ['127.0.0.1', undefined, '127.0.0.1'],
    // De outra máquina, o cabeçalho é só o que ela quis escrever.
    ['192.0.2.10', '100.64.0.7', '192.0.2.10'],
  ])('vindo de %s com X-Forwarded-For %s, o endereço é %s', (socket, forwarded, expected) => {
    expect(clientAddress(socket, forwarded)).toBe(expected)
  })
})
