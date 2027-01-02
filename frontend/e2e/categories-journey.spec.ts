import { expect, test } from '@playwright/test'
import { openItem } from './helpers.ts'
import { logIn } from './login.ts'

// O banco é o mesmo para todos os arquivos de teste, então este apaga o que cria.
test.beforeEach(({ page }) => logIn(page))

test('criar uma categoria, usar em regras e metas, renomear e excluir', async ({ page }) => {
  await test.step('criar', async () => {
    await page.goto('/categorias')
    await page.getByRole('button', { name: 'Nova categoria' }).click()
    const form = page.getByRole('form', { name: 'Nova categoria' })
    await form.getByLabel('Nome').fill('Moradia')
    await form.getByTitle('Marrom').click()
    await form.getByRole('button', { name: 'Salvar categoria' }).click()
    await expect(page.getByLabel('Opções de Moradia')).toBeVisible()
  })

  await test.step('aparece em Regras e em Metas', async () => {
    await page.goto('/regras')
    await page.getByRole('button', { name: 'Nova regra' }).click()
    await page.getByRole('form', { name: 'Nova regra' }).getByLabel('Vai para a categoria').selectOption({ label: 'Moradia' })

    await page.goto('/metas')
    await page.getByRole('button', { name: 'Nova meta' }).click()
    await expect(page.getByRole('option', { name: 'Moradia', exact: true })).toBeAttached()
  })

  await test.step('um nome que já existe dá erro', async () => {
    await page.goto('/categorias')
    await openItem(page, 'Moradia')
    await page.getByRole('button', { name: 'Editar Moradia' }).click()
    const form = page.getByRole('form', { name: 'Editar Moradia' })
    await form.getByLabel('Nome').fill('saude')
    await form.getByRole('button', { name: 'Salvar categoria' }).click()
    await expect(form.getByRole('alert')).toContainText('Já existe uma categoria')

    await form.getByLabel('Nome').fill('Casa')
    await form.getByRole('button', { name: 'Salvar categoria' }).click()
    await expect(page.getByLabel('Opções de Casa')).toBeVisible()
  })

  await test.step('excluir', async () => {
    // O item pode ter ficado aberto desde a edição; clicar de novo o fecharia.
    const remove = page.getByRole('button', { name: 'Excluir Casa' })
    if (!(await remove.isVisible())) await openItem(page, 'Casa')
    await remove.click()
    await page.getByRole('button', { name: 'Sim, excluir' }).click()
    await expect(page.getByLabel('Opções de Casa')).toHaveCount(0)
  })
})

test('um nome comprido cabe no celular, inclusive ao excluir', async ({ page }) => {
  const name = 'Moradia e contas da casa de praia alugada'.slice(0, 40).trim()
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/categorias')
  await page.getByRole('button', { name: 'Nova categoria' }).click()
  const form = page.getByRole('form', { name: 'Nova categoria' })
  await form.getByLabel('Nome').fill(name)
  await form.getByRole('button', { name: 'Salvar categoria' }).click()

  await openItem(page, name)
  await page.getByRole('button', { name: `Excluir ${name}` }).click()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBe(0)

  await page.getByRole('button', { name: 'Sim, excluir' }).click()
  await expect(page.getByLabel(`Opções de ${name}`)).toHaveCount(0)
})

test('a tela cabe no celular, e a barra cabe no computador', async ({ page }) => {
  for (const width of [375, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/categorias')
    await page.getByRole('button', { name: 'Nova categoria' }).click()
    const overflow = await page.evaluate(() => {
      const root = document.documentElement
      // A barra do rodapé no celular, a lateral no computador, e o topo nos dois.
      const bars = ['[data-slot="sidebar"]', '[data-slot="navbar"]', 'header > div'].map((selector) =>
        document.querySelector<HTMLElement>(selector)!,
      )
      return [root.scrollWidth - root.clientWidth, ...bars.map((bar) => bar.scrollWidth - bar.clientWidth)]
    })
    expect(overflow, `largura ${width}`).toEqual([0, 0, 0, 0])
  }
})
