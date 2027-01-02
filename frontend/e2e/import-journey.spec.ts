import { expect, test, type Page } from '@playwright/test'
import { chooseFile, confirmImport, createAccount, deleteAccount, openCategory, openItem, undoImport } from './helpers.ts'
import { logIn } from './login.ts'

// Fixtures anonimizadas do backend. Os valores esperados abaixo saem delas.
const CARD_FILE = 'nubank_card_sample.csv' // 11 linhas, compras de janeiro de 2025
const STATEMENT_FILE = 'nubank_statement_sample.csv' // 78 linhas, novembro de 2026

// O banco é o mesmo para todos os arquivos de teste, então este desfaz o que cria.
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
    await page.getByRole('link', { name: 'Lançamentos', exact: true }).click()
    await page.getByRole('link', { name: 'Importar CSV' }).click()
    await importFile(page, CARD_FILE, 'Cartão E2E · cartão', 11)
    await importFile(page, STATEMENT_FILE, 'Conta E2E · conta corrente', 78)
  })

  await test.step('corrigir a categoria de um lançamento', async () => {
    await page.getByRole('link', { name: 'Lançamentos', exact: true }).click()
    // O filtro começa no mês atual; o teste escolhe o mês da fixture para não depender de hoje.
    await page.getByLabel('Mês', { exact: true }).fill('2025-01')
    const category = await openCategory(page, 'Papelaria Alfa')
    await category.selectOption({ label: 'Educação' })
    // O seletor só muda quando a API confirma e a lista é buscada de novo.
    await expect(category.locator('option:checked')).toHaveText('Educação')
    // O filtro soma tudo o que está listado, inclusive o pagamento de fatura (spec 0142).
    const totals = page.getByRole('region', { name: 'Totais do filtro' })
    await expect(totals).toContainText(/Entradas\s*R\$\s500,00/)
    await expect(totals).toContainText(/Saídas\s*-R\$\s424,50/)
  })

  await test.step('ver o painel com a correção', async () => {
    const report = await openReport(page, '2025-01')
    await expect(reportLine(report, 'Total do mês')).toContainText(/R\$\s424,50/)
    await expect(reportLine(report, 'Educação')).toContainText(/R\$\s75,50/)

    // Os gráficos ficam na análise, que abre pelo Início com o mesmo mês.
    await page.goto('/?mes=2026-11')
    await page.getByRole('link', { name: 'Ver análise' }).click()
    // A legenda do acumulado fica acima do gráfico (e não sob a curva), que tem largura para ser lido.
    const caption = page.getByText(/^Acumulado por dia/)
    const chart = page.getByRole('img', { name: /^Gasto acumulado no mês/ })
    const captionBox = (await caption.boundingBox())!
    const chartBox = (await chart.boundingBox())!
    expect(captionBox.y + captionBox.height).toBeLessThanOrEqual(chartBox.y)
    expect(chartBox.width).toBeGreaterThan(300)
    const november = await openReport(page, '2026-11')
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
    await page.getByRole('link', { name: 'Lançamentos', exact: true }).click()
    await page.getByRole('link', { name: 'Importar CSV' }).click()
    await undoImport(page, CARD_FILE, 11)
    await undoImport(page, STATEMENT_FILE, 78)

    await page.goto('/?mes=2026-11')
    await expect(page.getByRole('heading', { name: 'Ainda não há gastos até este mês' })).toBeVisible()

    // Sem o lançamento, o gasto fixo volta a ficar em aberto.
    await page.goto('/gastos-fixos?mes=2026-11')
    const card = page.getByRole('article', { name: FIXED.name })
    await expect(card.getByRole('button', { name: /^Marcar como pago/ })).toBeVisible()
    await expect(card.getByRole('button', { name: /^Desmarcar/ })).toHaveCount(0)
  })

  // O app não apaga meta nem gasto fixo: encerrar é o que existe, e o histórico fica.
  await test.step('limpar: gasto fixo, meta e contas', async () => {
    // Nos cartões de um mês terminado não há botões: encerra pela visão do mês atual.
    await page.goto('/gastos-fixos')
    await endItem(page, FIXED.name)

    await page.goto('/metas')
    await endItem(page, 'Total do mês')

    await page.goto('/contas')
    await deleteAccount(page, 'Cartão E2E')
    await deleteAccount(page, 'Conta E2E')
  })
})

async function importFile(page: Page, filename: string, accountOption: string, rows: number) {
  await chooseFile(page, filename)
  // A tela reconhece o formato e sugere a conta do tipo certo.
  const account = page.getByLabel('Conta', { exact: true })
  await expect(account.locator('option:checked')).toHaveText(accountOption)
  await confirmImport(page, rows)
}

/** Encerra uma meta ou um gasto fixo pelo cartão dele na tela. */
async function endItem(page: Page, name: string) {
  const end = page.getByRole('button', { name: `Encerrar ${name}` })
  await openItem(page, name)
  await end.click()
  await page.getByRole('button', { name: 'Sim, encerrar' }).click()
  await expect(page.getByLabel(`Opções de ${name}`, { exact: true })).toHaveCount(0)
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
