import { expect, test } from '@playwright/test'
import { fillLogin } from './login.ts'

test('sem login não há app; sair e perder a sessão voltam para a tela de login', async ({ page, context }) => {
  const enter = page.getByRole('button', { name: 'Entrar' })

  await test.step('sem sessão, a API e as telas estão fechadas', async () => {
    expect((await page.request.get('/api/accounts')).status()).toBe(401)
    await page.goto('/contas')
    await expect(enter).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0)
  })

  await test.step('entrar leva à tela pedida, também no celular', async () => {
    await page.setViewportSize({ width: 375, height: 700 })
    await fillLogin(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible()
    await page.getByRole('button', { name: 'Minha conta' }).click()
    await page.getByRole('link', { name: 'Trocar senha' }).click()
    await expect(page.getByRole('heading', { name: 'Trocar senha' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  })

  await test.step('sair', async () => {
    await page.getByRole('button', { name: 'Minha conta' }).click()
    await page.getByRole('button', { name: 'Sair', exact: true }).click()
    await expect(enter).toBeVisible()
    expect((await page.request.get('/api/accounts')).status()).toBe(401)
  })

  await test.step('confiar no aparelho guarda o cookie por 30 dias; sair de todos o encerra', async () => {
    await page.getByRole('checkbox', { name: 'Confiar neste aparelho por 30 dias' }).check()
    await fillLogin(page)
    const [cookie] = await context.cookies()
    const days = (cookie!.expires - Date.now() / 1000) / 86_400
    expect(days).toBeGreaterThan(29)
    expect(days).toBeLessThanOrEqual(30)
    await page.goto('/senha')
    await page.getByRole('button', { name: 'Sair de todos os aparelhos' }).click()
    await page.getByRole('button', { name: 'Sair de todos', exact: true }).click()
    await expect(enter).toBeVisible()
    expect((await page.request.get('/api/accounts')).status()).toBe(401)
  })

  await test.step('sem o cookie, a próxima chamada volta ao login', async () => {
    await fillLogin(page)
    await context.clearCookies()
    await page.getByRole('link', { name: 'Planejar', exact: true }).click()
    await expect(enter).toBeVisible()
  })
})
