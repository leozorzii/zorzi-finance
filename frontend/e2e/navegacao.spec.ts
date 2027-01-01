import { expect, test, type Page } from '@playwright/test'
import { logIn } from './login.ts'

// Finanças: cada seção do menu, as abas dela e o título de cada página.
const FINANCE = [
  { section: 'Visão geral', pages: [['/', 'Visão geral']] },
  {
    section: 'Transações',
    pages: [
      ['/transacoes', 'Transações', 'Lançamentos'],
      ['/importar', 'Importar', 'Importar'],
      ['/faturas', 'Pagamentos de fatura', 'Faturas'],
    ],
  },
  {
    section: 'Planejar',
    pages: [
      ['/metas', 'Metas', 'Metas'],
      ['/gastos-fixos', 'Gastos fixos', 'Gastos fixos'],
      ['/parcelas', 'Parcelas', 'Parcelas'],
    ],
  },
  { section: 'Investir', pages: [['/investimentos', 'Investimentos']] },
  {
    section: 'Ajustes',
    pages: [
      ['/categorias', 'Categorias', 'Categorias'],
      ['/regras', 'Regras', 'Regras'],
      ['/contas', 'Contas', 'Contas'],
      ['/senha', 'Trocar senha', 'Senha'],
    ],
  },
] as const

const TRAINING = [
  ['Histórico', '/treinos/historico'],
  ['Fichas', '/treinos/fichas'],
  ['Semana', '/treinos/semana'],
  ['Hoje', '/treinos'],
] as const

/** O menu que está à vista: a barra lateral no computador, o rodapé no celular. */
const menu = (page: Page) => page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true })
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const path = (page: Page) => new URL(page.url()).pathname
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function chooseModule(page: Page, name: string, width: number) {
  if (width < 768) await page.getByRole('button', { name: /^Módulo/ }).click()
  await page.getByRole('list', { name: 'Módulos' }).getByRole('link', { name, exact: true }).click()
}

for (const width of [375, 1440]) {
  test(`navegação a ${width} px: toda página por cliques, e o endereço direto`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await logIn(page)

    await test.step('finanças: seção e aba', async () => {
      for (const { section, pages } of FINANCE) {
        const item = menu(page).getByRole('link', { name: section, exact: true })
        await item.click()
        for (const [address, heading, tab] of pages) {
          if (tab) {
            const link = page.getByRole('navigation', { name: `Páginas de ${section}` }).getByRole('link', {
              name: tab,
              exact: true,
            })
            await link.click()
            await expect(link).toHaveAttribute('aria-current', 'page')
          }
          await expect(title(page)).toHaveText(heading)
          await expect(item).toHaveAttribute('aria-current', /page|true/)
          expect(path(page)).toBe(address)
          expect(await overflow(page), address).toBeLessThanOrEqual(0)
        }
      }
    })

    await test.step('o endereço direto marca a seção e a aba', async () => {
      await page.goto('/faturas')
      await expect(menu(page).getByRole('link', { name: 'Transações', exact: true })).toHaveAttribute(
        'aria-current',
        'true',
      )
      await expect(page.getByRole('link', { name: 'Faturas', exact: true })).toHaveAttribute('aria-current', 'page')
    })

    await test.step('treinos e volta', async () => {
      await chooseModule(page, 'Treinos', width)
      for (const [name, address] of TRAINING) {
        await menu(page).getByRole('link', { name, exact: true }).click()
        await expect(menu(page).getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page')
        expect(path(page)).toBe(address)
        expect(await overflow(page), address).toBeLessThanOrEqual(0)
      }
      await chooseModule(page, 'Finanças', width)
      await expect(title(page)).toHaveText('Visão geral')
    })

    await test.step('endereço que não existe', async () => {
      for (const [address, back, heading] of [
        ['/saude', 'Ir para Visão geral', 'Visão geral'],
        ['/treinos/nada', 'Ir para Treinos', 'Treinos'],
      ]) {
        await page.goto(address)
        await expect(title(page)).toHaveText('Página não encontrada')
        await page.getByRole('link', { name: back }).click()
        await expect(title(page)).toHaveText(heading)
      }
    })
  })
}
