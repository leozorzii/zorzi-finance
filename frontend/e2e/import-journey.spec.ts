import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { logIn } from './login.ts'

// As mesmas fixtures anonimizadas dos testes do backend. Os valores esperados abaixo saem delas.
const FIXTURES = path.resolve(import.meta.dirname, '../../backend/tests/fixtures')
const CARD_FILE = 'nubank_card_sample.csv' // 11 linhas, compras de janeiro de 2025
const STATEMENT_FILE = 'nubank_statement_sample.csv' // 78 linhas, novembro de 2026

// Um débito do extrato de novembro (FARMACIA BEM ESTAR 12, dia 9).
const FIXED = { name: 'Farmácia', amount: '23,17', day: '9' }

test.beforeEach(({ page }) => logIn(page))

test('criar contas, importar, corrigir categoria, ver o painel e desfazer', async ({ page }) => {
  await test.step('criar uma conta de cartão e uma conta corrente', async () => {
    await page.goto('/contas')
    await createAccount(page, { name: 'Cartão E2E', type: 'Cartão de crédito', closingDay: '3', dueDay: '10' })
    await createAccount(page, { name: 'Conta E2E', type: 'Conta corrente' })
  })

  await test.step('importar a fatura e o extrato', async () => {
    await page.getByRole('link', { name: 'Importar' }).click()
    await importFile(page, CARD_FILE, 'Cartão E2E · cartão', 11)
    await importFile(page, STATEMENT_FILE, 'Conta E2E · conta corrente', 78)
  })

  await test.step('corrigir a categoria de um lançamento', async () => {
    await page.getByRole('link', { name: 'Transações' }).click()
    // O filtro começa no mês atual; o teste escolhe o mês da fixture para não depender de hoje.
    await page.getByLabel('Mês', { exact: true }).fill('2025-01')
    const category = page.getByRole('combobox', { name: /^Categoria de Papelaria Alfa/ })
    await category.selectOption({ label: 'Educação' })
    // O seletor só muda quando a API confirma e a lista é buscada de novo.
    await expect(category.locator('option:checked')).toHaveText('Educação')
  })

  await test.step('ver o painel com a correção', async () => {
    const report = await openReport(page, '2025-01')
    await expect(reportLine(report, 'Total do mês')).toContainText(/R\$\s424,50/)
    await expect(reportLine(report, 'Educação')).toContainText(/R\$\s75,50/)

    const november = await openReport(page, '2026-11')
    // A legenda do acumulado fica acima do gráfico (e não sob a curva), que tem largura para ser lido.
    const caption = page.getByText(/^Acumulado por dia/)
    const chart = page.getByRole('img', { name: /^Gasto acumulado no mês/ })
    const captionBox = (await caption.boundingBox())!
    const chartBox = (await chart.boundingBox())!
    expect(captionBox.y + captionBox.height).toBeLessThanOrEqual(chartBox.y)
    expect(chartBox.width).toBeGreaterThan(300)
    await expect(reportLine(november, 'Total do mês')).toContainText(/R\$\s5\.615,37/)
    // Dois reembolsos da 99 (10,62 e 10,31) abatem o gasto de transporte.
    await expect(reportLine(november, 'Gasto bruto')).toContainText(/R\$\s5\.636,30/)
    await expect(reportLine(november, 'Reembolsos abatidos')).toContainText(/R\$\s20,93/)
  })

  await test.step('criar uma meta e ver o realizado do mês', async () => {
    await page.goto('/metas?mes=2026-11')
    await page.getByRole('button', { name: 'Nova meta' }).click()
    const form = page.getByRole('form', { name: 'Nova meta' })
    await form.getByLabel('Tipo', { exact: true }).selectOption({ label: 'Limite total do mês' })
    await form.getByLabel('Valor (R$)').fill('6.000,00')
    await form.getByLabel(/Vale a partir de/).fill('2026-11')
    await form.getByRole('button', { name: 'Salvar meta' }).click()
    const card = page.getByRole('article', { name: 'Total do mês' })
    // O mesmo total líquido do painel. O estado não é conferido: depende de o mês já ter acabado.
    await expect(card).toContainText(/R\$\s5\.615,37\s*de R\$\s6\.000,00/)
  })

  await test.step('cadastrar um gasto fixo e vincular o lançamento sugerido', async () => {
    await page.goto('/gastos-fixos?mes=2026-11')
    await page.getByRole('button', { name: 'Novo gasto fixo' }).click()
    const form = page.getByRole('form', { name: 'Novo gasto fixo' })
    // Os valores saem de um débito da fixture do extrato.
    await form.getByLabel('Nome').fill(FIXED.name)
    await form.getByLabel('Categoria').selectOption({ label: 'Outros' })
    await form.getByLabel('Valor previsto (R$)').fill(FIXED.amount)
    await form.getByLabel('Dia do vencimento').fill(FIXED.day)
    await form.getByLabel('Vale a partir de (mês)').fill('2026-11')
    await form.getByRole('button', { name: 'Salvar gasto fixo' }).click()
    const card = page.getByRole('article', { name: FIXED.name })
    await card.getByRole('button', { name: /^Confirmar lançamento/ }).first().click()
    await expect(card.getByText('Pago', { exact: true })).toBeVisible()
  })

  await test.step('desfazer as importações', async () => {
    await page.getByRole('link', { name: 'Importar' }).click()
    await undoImport(page, CARD_FILE, 11)
    await undoImport(page, STATEMENT_FILE, 78)

    await page.goto('/?mes=2026-11')
    await expect(page.getByRole('heading', { name: 'Ainda não há gastos até este mês' })).toBeVisible()

    // Sem o lançamento, o gasto fixo volta a ficar em aberto.
    await page.goto('/gastos-fixos?mes=2026-11')
    const card = page.getByRole('article', { name: FIXED.name })
    await expect(card.getByRole('button', { name: /como pago$/ })).toBeVisible()
    await expect(card.getByRole('button', { name: /^Desmarcar/ })).toHaveCount(0)
  })
})

test('no celular, o menu "Mais" leva às outras páginas', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await page.goto('/metas')
  const more = page.getByRole('button', { name: 'Mais' })
  await expect(page.getByRole('link', { name: 'Regras' })).toBeHidden()

  await more.click()
  await page.getByRole('link', { name: 'Regras' }).click()

  await expect(page).toHaveURL(/\/regras$/)
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  // Sem rolagem lateral na tela estreita.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})

async function createAccount(
  page: Page,
  account: { name: string; type: string; closingDay?: string; dueDay?: string },
) {
  await page.getByRole('button', { name: 'Nova conta' }).click()
  const form = page.getByRole('form', { name: 'Nova conta' })
  await form.getByLabel('Nome', { exact: true }).fill(account.name)
  await form.getByLabel('Tipo', { exact: true }).selectOption({ label: account.type })
  if (account.closingDay && account.dueDay) {
    await form.getByLabel('Dia do fechamento da fatura').selectOption(account.closingDay)
    await form.getByLabel('Dia do vencimento da fatura').selectOption(account.dueDay)
  }
  await form.getByRole('button', { name: 'Salvar conta' }).click()
  await expect(page.getByRole('heading', { name: account.name })).toBeVisible()
}

async function importFile(page: Page, filename: string, accountOption: string, rows: number) {
  await page.getByLabel('Arquivo CSV').setInputFiles(path.join(FIXTURES, filename))
  // A tela reconhece o formato e sugere a conta do tipo certo.
  const account = page.getByLabel('Conta', { exact: true })
  await expect(account.locator('option:checked')).toHaveText(accountOption)
  await page.getByRole('button', { name: 'Gerar prévia' }).click()
  await expect(page.getByText(`${rows} nova(s) · 0 já importada(s)`)).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await expect(page.getByText(`${rows} lançamento(s) importado(s)`)).toBeVisible()
}

/** Abre o painel num mês fixo e devolve o relatório mensal já expandido. */
async function openReport(page: Page, month: string) {
  await page.goto(`/?mes=${month}`)
  const report = page.getByRole('group').filter({ hasText: 'Relatório mensal de gastos' })
  await report.getByText('Relatório mensal de gastos').click()
  return report
}

/** A linha "rótulo: valor" do relatório. */
function reportLine(report: ReturnType<Page['getByRole']>, label: string) {
  return report.getByRole('term').filter({ hasText: label }).locator('..')
}

async function undoImport(page: Page, filename: string, rows: number) {
  const entry = page.getByRole('listitem').filter({ hasText: filename })
  await entry.getByRole('button', { name: 'Desfazer' }).click()
  await entry.getByRole('button', { name: 'Sim, desfazer' }).click()
  await expect(page.getByText(`Importação desfeita: ${rows} lançamento(s) removido(s).`)).toBeVisible()
  await expect(entry).toHaveCount(0)
}
