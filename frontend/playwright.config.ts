import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { E2E_PASSWORD, E2E_USER } from './e2e/login.ts'

// Testes de ponta a ponta: sobem a API real, com um banco SQLite novo, e o front apontando para ela.
// Portas próprias, para não esbarrar (nem reaproveitar) o que você já tem rodando no dev.
const API_URL = 'http://127.0.0.1:8012'
const WEB_URL = 'http://127.0.0.1:5182'

// O Playwright lê este arquivo de novo em cada processo de teste; a variável de ambiente
// garante que só a primeira leitura crie a pasta temporária.
process.env.E2E_DATA_DIR ??= mkdtempSync(path.join(os.tmpdir(), 'zorzi-e2e-'))
const dataDir = process.env.E2E_DATA_DIR.replaceAll('\\', '/')

export default defineConfig({
  testDir: './e2e',
  // Um banco só para a execução toda: um teste por vez, e sem repetir o que falhou
  // (a repetição começaria com o banco sujo e ainda esconderia instabilidade).
  workers: 1,
  // Cada teste começa com um login, que sozinho pode levar alguns segundos.
  timeout: 90_000,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'API',
      // O usuário é criado antes de a API subir. Sem aspas nem espaço antes do `|`: vale no cmd e no sh.
      command:
        'uv run alembic upgrade head' +
        ` && echo ${E2E_PASSWORD}| uv run python -m app.auth create-user --username ${E2E_USER} --password-stdin` +
        ' && uv run uvicorn app.main:app --host 127.0.0.1 --port 8012 --no-proxy-headers',
      cwd: '../backend',
      url: `${API_URL}/ready`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: `sqlite:///${dataDir}/e2e.db`,
        // Arquivo que não existe: os testes nunca leem o data/seed.json pessoal.
        SEED_FILE: `${dataDir}/seed.json`,
        // Os testes nunca consultam o Banco Central.
        CDI_FETCH_ENABLED: 'false',
        // O front do e2e é HTTP local, em outra porta.
        APP_ORIGINS: JSON.stringify([WEB_URL]),
        SESSION_COOKIE_SECURE: 'false',
        TRUST_PROXY: 'false',
      },
    },
    {
      name: 'Front',
      command: 'npm run dev -- --host 127.0.0.1 --port 5182 --strictPort',
      url: WEB_URL,
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: API_URL },
    },
  ],
})
