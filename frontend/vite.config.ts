import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { clientAddress, SECURITY_HEADERS } from './preview-server.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      // Sem `VITE_DEMO_MOCKS=1` as telas fictícias nem entram no pacote (spec 0131).
      ...(loadEnv(mode, import.meta.dirname).VITE_DEMO_MOCKS === '1'
        ? []
        : [{ find: /^@\/mocks\/registry$/, replacement: path.resolve(import.meta.dirname, './src/mocks/registry.off.ts') }]),
      { find: '@', replacement: path.resolve(import.meta.dirname, './src') },
    ],
  },
  server: {
    // Acesso pelos seus aparelhos com `tailscale serve`: só nomes da sua rede Tailscale. Vale também
    // para o `vite preview`.
    allowedHosts: ['.ts.net'],
    // No dev, o front chama /api/... e o Vite repassa para o FastAPI (sem CORS).
    proxy: {
      '/api': {
        // Outra porta? Defina API_PROXY_TARGET antes de rodar `npm run dev`.
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
        // Sobrescreve o que o cliente mandar. A API só lê com TRUST_PROXY (ver start.ps1).
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            proxyReq.setHeader('X-Real-IP', clientAddress(req.socket.remoteAddress, req.headers['x-forwarded-for']))
          })
        },
      },
    },
  },
  // Só o `preview`: o `dev` precisa de script embutido para atualizar a tela sozinho.
  preview: { headers: SECURITY_HEADERS },
  test: {
    // Testes de lógica pura rodam em node; testes de tela (.test.tsx) pedem jsdom
    // com o comentário `// @vitest-environment jsdom` no topo do arquivo.
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', '*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    // Ver src/test/setup.ts.
    testTimeout: 20_000,
  },
}))
