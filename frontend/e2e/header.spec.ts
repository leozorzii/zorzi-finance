import { expect, test } from '@playwright/test'
import { logIn } from './login.ts'

test('o nome fica no topo sem quebrar nem espremer os links', async ({ page }) => {
  await logIn(page)

  // 768 e 1279/1280 são as bordas em que a barra muda; 1536 volta a ter folga.
  for (const width of [768, 1024, 1279, 1280, 1366, 1536]) {
    await page.setViewportSize({ width, height: 800 })
    // /categorias mostra o menu de finanças, o mais comprido.
    await page.goto('/categorias')
    // O Chromium dos testes não tem barra de rolagem; no Windows ela tira largura da página.
    await page.addStyleTag({ content: 'body { padding-right: 17px !important }' })
    await expect(page.getByRole('button', { name: /Módulo/ })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)

    const header = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Principal"]')!
      const name = nav.parentElement!.querySelector('span')!
      const items = [...nav.querySelectorAll<HTMLElement>('a, button')].filter((item) => item.offsetParent)
      const actions = nav.nextElementSibling!.getBoundingClientRect()
      const switcher = name.nextElementSibling!.getBoundingClientRect()
      return {
        name: name.getBoundingClientRect().width,
        // Duas linhas de texto cabem nos 44 px do link: o que se mede é a altura do texto.
        wrapped: items
          .filter((item) => [...item.querySelectorAll('span')].some((text) => text.offsetHeight > 24))
          .map((item) => item.textContent),
        // Nome e seletor dividem a altura da barra.
        overTop: Math.round(Math.max(0, -name.getBoundingClientRect().top)),
        underBottom: Math.round(Math.max(0, switcher.bottom - nav.parentElement!.getBoundingClientRect().bottom)),
        beforeSwitcher: Math.round(items[0].getBoundingClientRect().left - switcher.right),
        beforeActions: Math.round(actions.left - Math.max(...items.map((item) => item.getBoundingClientRect().right))),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })

    // Fora de vista (`sr-only`) o nome teria 1 px.
    expect(header.name, `nome em ${width}`).toBeGreaterThan(70)
    expect(header.wrapped, `links quebrados em ${width}`).toEqual([])
    expect(header.beforeSwitcher, `links sobre o seletor em ${width}`).toBeGreaterThanOrEqual(0)
    expect(header.beforeActions, `links sobre os botões em ${width}`).toBeGreaterThanOrEqual(0)
    expect([header.overTop, header.underBottom], `altura em ${width}`).toEqual([0, 0])
    expect(header.overflow, `rolagem lateral em ${width}`).toBe(0)
  }
})
