import { expect, test, type Page } from '@playwright/test'
import { chooseFile, confirmImport, createAccount, deleteAccount, undoImport } from './helpers.ts'
import { logIn } from './login.ts'

// Fixture anonimizada: 11 lançamentos de janeiro de 2025.
const FILE = 'nubank_card_sample.csv'
const ACCOUNT = 'Cartão Regras'

// O banco é o mesmo para todos os arquivos de teste, então este desfaz tudo o que cria.
test.beforeEach(({ page }) => logIn(page))

test('reimportar não duplica, e reaplicar regras respeita a escolha manual e pode ser desfeito', async ({ page }) => {
  await test.step('criar o cartão e importar a fatura', async () => {
    await page.goto('/contas')
    await createAccount(page, { name: ACCOUNT, type: 'Cartão de crédito', closingDay: '3', dueDay: '10' })

    await chooseAccountFile(page)
    await confirmImport(page, 11)
  })

  await test.step('importar o mesmo arquivo de novo não traz nada', async () => {
    await chooseAccountFile(page)
    await page.getByRole('button', { name: 'Gerar prévia' }).click()
    await expect(page.getByText('0 nova(s) · 11 já importada(s)')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Confirmar importação' })).toBeDisabled()
  })

  await test.step('escolher uma categoria à mão', async () => {
    await openTransactions(page)
    await categoryOf(page, 'Pg *Loja Exemplo').selectOption({ label: 'Lazer' })
    await expectCategory(page, 'Pg *Loja Exemplo', 'Lazer')
    await expectCategory(page, 'Papelaria Alfa', 'Outros')
  })

  await test.step('criar uma regra que pega os dois lançamentos', async () => {
    await page.goto('/regras')
    await page.getByRole('button', { name: 'Nova regra' }).click()
    const form = page.getByRole('form', { name: 'Nova regra' })
    await form.getByLabel('Nome da regra').fill('Regra E2E')
    await form.getByLabel('Vai para a categoria').selectOption({ label: 'Educação' })
    await form.getByLabel('Comparação').selectOption('regex')
    await form.getByLabel('Texto ou valor').fill('PAPELARIA ALFA|LOJA EXEMPLO')
    await form.getByRole('button', { name: 'Salvar regra' }).click()
    await expect(page.getByRole('button', { name: 'Editar Regra E2E' })).toBeVisible()
  })

  await test.step('a prévia protege a escolha manual', async () => {
    await page.getByRole('button', { name: 'Ver o que mudaria' }).click()
    await expect(page.getByText(/^1 lançamento\(s\) ficariam diferentes, mas você escolheu/)).toBeVisible()
    await page.getByRole('button', { name: 'Aplicar a 1 lançamento(s)' }).click()
    await expect(page.getByText('1 lançamento(s) mudaram de categoria.')).toBeVisible()

    await openTransactions(page)
    await expectCategory(page, 'Papelaria Alfa', 'Educação')
    await expectCategory(page, 'Pg *Loja Exemplo', 'Lazer')
  })

  await test.step('desfazer devolve a categoria anterior', async () => {
    await page.goto('/regras')
    await page.getByRole('button', { name: /^Desfazer aplicação de/ }).click()
    await page.getByRole('button', { name: 'Sim, desfazer' }).click()
    await expect(page.getByRole('button', { name: /^Desfazer aplicação de/ })).toHaveCount(0)

    await openTransactions(page)
    await expectCategory(page, 'Papelaria Alfa', 'Outros')
    await expectCategory(page, 'Pg *Loja Exemplo', 'Lazer')
  })

  await test.step('limpar: regra, importação e conta', async () => {
    await page.goto('/regras')
    const rule = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Editar Regra E2E' }) })
    await rule.getByRole('button', { name: /Excluir/ }).click()
    await rule.getByRole('button', { name: 'Sim, excluir' }).click()
    await expect(rule).toHaveCount(0)

    await page.goto('/importar')
    await undoImport(page, FILE, 11)

    await page.goto('/contas')
    await deleteAccount(page, ACCOUNT)
  })
})

async function chooseAccountFile(page: Page) {
  await page.goto('/importar')
  await chooseFile(page, FILE)
  // Se outro arquivo de teste falhar antes de limpar, sobra um cartão: escolhe este pelo nome.
  await page.getByLabel('Conta', { exact: true }).selectOption({ label: `${ACCOUNT} · cartão` })
}

async function openTransactions(page: Page) {
  await page.goto('/transacoes')
  await page.getByLabel('Mês', { exact: true }).fill('2025-01')
}

function categoryOf(page: Page, name: string) {
  return page.getByRole('combobox', { name: `Categoria de ${name}` })
}

async function expectCategory(page: Page, name: string, category: string) {
  await expect(categoryOf(page, name).locator('option:checked')).toHaveText(category)
}
