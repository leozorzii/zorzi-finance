import { expect, test, type Page } from '@playwright/test'
import { logIn } from './login.ts'

// Finanças: cada seção, as abas dela e o título de cada página. Os ajustes abrem pela engrenagem do topo.
const FINANCE = [
  { section: 'Início', pages: [['/', 'Início']] },
  { section: 'Lançamentos', pages: [['/transacoes', 'Lançamentos']] },
  {
    section: 'Planejar',
    pages: [
      ['/metas', 'Metas', 'Metas'],
      ['/compromissos', 'Gastos fixos', 'Compromissos'],
    ],
  },
  { section: 'Investir', pages: [['/investimentos', 'Investimentos']] },
  {
    section: 'Ajustes',
    pages: [
      ['/categorias', 'Categorias e regras', 'Categorias'],
      ['/contas', 'Contas', 'Contas'],
      ['/senha', 'Trocar senha', 'Senha'],
    ],
  },
] as const

// Os endereços de antes, com a consulta que precisa sobreviver.
const OLD_ADDRESSES = [
  ['/gastos-fixos?mes=2026-11', '/compromissos?mes=2026-11', 'Gastos fixos'],
  ['/parcelas?mes=2026-11', '/compromissos?ver=parcelas&mes=2026-11', 'Parcelas'],
  ['/regras', '/categorias#regras', 'Categorias e regras'],
  ['/faturas', '/revisar#faturas', 'Para revisar'],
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
        const parent = section === 'Ajustes' ? page.getByRole('banner') : menu(page)
        const item = parent.getByRole('link', { name: section, exact: true })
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

    await test.step('as páginas sem item no menu abrem pelos botões, e a seção continua marcada', async () => {
      for (const [section, name, address, heading] of [
        ['Lançamentos', 'Importar CSV', '/importar', 'Importar'],
        ['Início', 'Ligar pagamentos de fatura', '/revisar', 'Para revisar'],
        ['Início', 'Abrir a fila', '/revisar', 'Para revisar'],
        ['Início', 'Ver análise', '/analise', 'Análise'],
      ]) {
        // A ligação das faturas parte de Lançamentos; o resto, da própria seção.
        const from = name === 'Ligar pagamentos de fatura' ? 'Lançamentos' : section
        await menu(page).getByRole('link', { name: from, exact: true }).click()
        await page.getByRole('main').getByRole('link', { name }).click()
        await expect(title(page)).toHaveText(heading)
        expect(path(page)).toBe(address)
        await expect(menu(page).getByRole('link', { name: section, exact: true })).toHaveAttribute('aria-current', 'true')
        expect(await overflow(page), address).toBeLessThanOrEqual(0)
      }
    })

    await test.step('os endereços antigos levam ao lugar novo', async () => {
      for (const [before, after, heading] of OLD_ADDRESSES) {
        await page.goto(before)
        await expect(title(page)).toHaveText(heading)
        const url = new URL(page.url())
        expect(url.pathname + url.search + url.hash).toBe(after)
        expect(await overflow(page), before).toBeLessThanOrEqual(0)
      }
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
      await expect(title(page)).toHaveText('Início')
    })

    await test.step('endereço que não existe', async () => {
      for (const [address, back, heading] of [
        ['/saude', 'Ir para Início', 'Início'],
        ['/treinos/nada', 'Ir para Treinos', 'Treinos'],
        // Seção só do demo: sem as duas travas ela não existe.
        ['/treinos/progresso', 'Ir para Treinos', 'Treinos'],
      ]) {
        await page.goto(address)
        await expect(title(page)).toHaveText('Página não encontrada')
        await page.getByRole('link', { name: back }).click()
        await expect(title(page)).toHaveText(heading)
      }
    })
  })
}

test('a seção atual se mantém no voltar, no recarregar e no teclado, e o módulo aparece pelo nome', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await logIn(page)
  const current = (name: string) => menu(page).getByRole('link', { name, exact: true })
  // Entre `md` e `xl` a barra só tem ícones: o nome do módulo está no topo.
  const banner = page.getByRole('banner')
  await expect(banner.getByText('Finanças', { exact: true }).filter({ visible: true })).toBeVisible()

  await current('Planejar').click()
  await page.getByRole('navigation', { name: 'Páginas de Planejar' }).getByRole('link', { name: 'Compromissos' }).click()
  await page.reload()
  await expect(title(page)).toHaveText('Gastos fixos')
  await expect(current('Planejar')).toHaveAttribute('aria-current', 'true')

  await chooseModule(page, 'Treinos', 900)
  await expect(banner.getByText('Treinos', { exact: true }).filter({ visible: true })).toBeVisible()
  await page.goBack()
  await expect(title(page)).toHaveText('Gastos fixos')
  await expect(current('Planejar')).toHaveAttribute('aria-current', 'true')
  await page.goForward()
  await expect(current('Hoje')).toHaveAttribute('aria-current', 'page')

  await page.setViewportSize({ width: 375, height: 800 })
  const switcher = page.getByRole('button', { name: /^Módulo/ })
  await switcher.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('list', { name: 'Módulos' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('list', { name: 'Módulos' })).toBeHidden()
  await expect(switcher).toBeFocused()
  await current('Histórico').focus()
  await page.keyboard.press('Enter')
  await expect(current('Histórico')).toHaveAttribute('aria-current', 'page')
})
