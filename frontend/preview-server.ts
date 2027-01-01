// O que o `vite preview` precisa para o uso diário (`scripts/start.ps1`). Importado pelo vite.config.ts.

// Os mesmos do nginx.conf (um teste compara os dois): quem usa pelo script não fica menos protegido
// que no contêiner.
export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
}

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1']

/**
 * De qual aparelho veio o pedido, para o limite de tentativas de login. O `tailscale serve` chega
 * pelo próprio computador e informa o aparelho em `X-Forwarded-For`; de fora, o cabeçalho não vale.
 */
export function clientAddress(socketAddress: string | undefined, forwardedFor: string | string[] | undefined): string {
  const socket = socketAddress ?? 'unknown'
  if (!LOOPBACK.includes(socket)) return socket
  const last = [forwardedFor].flat().join(',').split(',').pop()?.trim()
  return last || socket
}
