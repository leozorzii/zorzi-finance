import { expect, type Page } from '@playwright/test'

// Usuário descartável, criado no banco temporário pelo playwright.config.ts.
export const E2E_USER = 'e2e'
export const E2E_PASSWORD = 'frase-ficticia-do-e2e'

/** Entra pela tela de login. Cada teste começa com um navegador sem cookies. */
export async function logIn(page: Page) {
  await page.goto('/')
  await fillLogin(page)
}

export async function fillLogin(page: Page) {
  await page.getByLabel('Usuário').fill(E2E_USER)
  await page.getByLabel('Senha', { exact: true }).fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  // Conferir a senha é caro de propósito (scrypt); em alguns computadores passa dos 5 s padrão.
  await expect(page.getByRole('button', { name: 'Minha conta' })).toBeVisible({ timeout: 30_000 })
}
