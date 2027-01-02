import { expect, test } from '@playwright/test'
import { logIn } from './login.ts'

test('a barra lateral fica no lugar sem cobrir o conteúdo nem o topo', async ({ page }) => {
  await logIn(page)

  // 768 é onde a barra aparece; 1279/1280 é onde ela ganha os rótulos.
  for (const width of [768, 1024, 1279, 1280, 1366, 1536]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/categorias')
    // O Chromium dos testes não tem barra de rolagem; no Windows ela tira largura da página.
    await page.addStyleTag({ content: 'body { padding-right: 17px !important }' })
    const sidebar = page.locator('[data-slot="sidebar"]')
    await expect(sidebar.getByRole('link', { name: 'Investir' })).toBeVisible()
    await expect(page.getByRole('banner').getByRole('link', { name: 'Ajustes' })).toBeVisible()
    await expect(page.getByText('Zorzi Finance').filter({ visible: true })).toHaveCount(1)
    await page.evaluate(() => document.fonts.ready)

    const layout = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('[data-slot="sidebar"]')!
      const right = bar.getBoundingClientRect().right
      const covered = [...document.querySelectorAll('header button, header a, main')].filter(
        (item) => item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().left < right,
      )
      return {
        width: Math.round(bar.getBoundingClientRect().width),
        covered: covered.length,
        barOverflow: bar.scrollWidth - bar.clientWidth,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })

    expect(layout, `largura ${width}`).toEqual({
      width: width < 1280 ? 72 : 232,
      covered: 0,
      barOverflow: 0,
      overflow: 0,
    })
  }
})
