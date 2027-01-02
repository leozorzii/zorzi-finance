import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { openItem } from './helpers.ts'
import { logIn } from './login.ts'

// Planilha inventada, gerada na pasta temporária pelo mesmo código dos testes do backend: nenhum
// .xlsx entra no repositório. Os valores esperados saem de backend/tests/plan_workbook.py.
const BACKEND = path.resolve(import.meta.dirname, '../../backend')
const FILE = 'plano-e2e.xlsx'

const DESTINATIONS = {
  '3.1.1 ALUGUEL': 'Não importar',
  '3.1.2 ENERGIA': 'Não importar',
  '3.2.1 SUPERMERCADO': 'Alimentação',
  '3.2.2 RESTAURANTES': 'Alimentação',
  '3.3.1 CURSOS': 'Educação',
  '3.4.1 STREAMING': 'Assinaturas',
  '3.5.1 APORTES': 'Meta de aporte',
}

test.beforeEach(({ page }) => logIn(page))

test('importar o plano anual, conferir dois meses e desfazer', async ({ page }) => {
  const file = path.join(process.env.E2E_DATA_DIR!, FILE)
  execFileSync('uv', ['run', 'python', '-m', 'tests.plan_workbook', file], { cwd: BACKEND })

  await test.step('escolher a planilha e o destino de cada linha, no celular', async () => {
    await page.setViewportSize({ width: 375, height: 700 })
    await page.goto('/metas')
    await page.getByRole('button', { name: 'Importar plano anual' }).click()
    await page.getByLabel('Planilha do plano (.xlsx)').setInputFiles(file)
    const create = page.getByRole('button', { name: 'Criar metas' })
    await expect(create).toBeDisabled()
    for (const [line, destination] of Object.entries(DESTINATIONS)) {
      await page.getByRole('combobox', { name: `Destino de ${line}` }).selectOption({ label: destination })
    }
    // Janeiro: 800 + 100,25 + 30,30 de limites, 300 de aporte e 1.200,30 de fora.
    const january = page.getByRole('row', { name: /janeiro de 2027/ })
    await expect(january).toContainText(/Limites\s*R\$\s930,55/)
    await expect(january).toContainText(/Aporte\s*R\$\s300,00/)
    await expect(january).toContainText(/De fora\s*R\$\s1\.200,30/)
    await expect(january).toContainText(/Sem destino\s*R\$\s0,00/)
    await expect(january).toContainText(/R\$\s2\.430,85/)
    // Sem rolagem lateral na tela estreita.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

    await create.click()
    await expect(page.getByText(/^4 metas criadas com o plano de 2027/)).toBeVisible()
  })

  await test.step('cada mês tem o seu valor', async () => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await expectTarget(page, '2027-01', 'Alimentação', /de R\$\s900,25/)
    await expectTarget(page, '2027-02', 'Alimentação', /de R\$\s850,50/)
    await expectTarget(page, '2027-02', 'Meta de aporte', /de R\$\s300,00/)
  })

  await test.step('desfazer apaga as metas do plano', async () => {
    await page.getByRole('button', { name: 'Importar plano anual' }).click()
    await openItem(page, FILE)
    await page.getByRole('button', { name: `Desfazer ${FILE}` }).click()
    await page.getByRole('button', { name: 'Sim, desfazer' }).click()
    await expect(page.getByText('Plano desfeito: 4 metas apagadas.')).toBeVisible()
    await expect(page.getByRole('article', { name: 'Alimentação' })).toHaveCount(0)
    await expect(page.getByRole('article', { name: 'Meta de aporte' })).toHaveCount(0)
  })
})

async function expectTarget(page: Page, month: string, goal: string, target: RegExp) {
  await page.goto(`/metas?mes=${month}`)
  await expect(page.getByRole('article', { name: goal })).toContainText(target)
}
