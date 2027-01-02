import path from 'node:path'
import { expect, type Page } from '@playwright/test'

// Passos que mais de uma jornada repete. O login fica em login.ts, que o config também usa.

// As mesmas fixtures anonimizadas dos testes do backend.
const FIXTURES = path.resolve(import.meta.dirname, '../../backend/tests/fixtures')

/** Cria a conta pela tela de contas, que já precisa estar aberta. */
export async function createAccount(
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

/** Abre o item da lista: é ali que ficam editar, excluir, desfazer e afins. */
export async function openItem(page: Page, item: string) {
  await page.getByLabel(`Opções de ${item}`, { exact: true }).click()
}

/** Exclui uma conta sem importações, na tela de contas. */
export async function deleteAccount(page: Page, name: string) {
  await openItem(page, name)
  await page.getByRole('button', { name: `Excluir ${name}` }).click()
  await page.getByRole('button', { name: 'Sim, excluir' }).click()
  await expect(page.getByRole('heading', { name })).toHaveCount(0)
}

/** Escolhe a fixture na tela de importação, que já precisa estar aberta. */
export async function chooseFile(page: Page, filename: string) {
  await page.getByLabel('Arquivo CSV').setInputFiles(path.join(FIXTURES, filename))
}

/** Gera a prévia de um arquivo ainda não importado e confirma. */
export async function confirmImport(page: Page, rows: number) {
  await page.getByRole('button', { name: 'Gerar prévia' }).click()
  await expect(page.getByText(`${rows} nova(s) · 0 já importada(s)`)).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar importação' }).click()
  await expect(page.getByText(`${rows} lançamento(s) importado(s)`)).toBeVisible()
}

/**
 * Abre o lançamento na tela de Lançamentos e devolve o seletor de categoria dele. Fechada, a
 * linha só mostra a etiqueta.
 */
export async function openCategory(page: Page, name: string) {
  const toggle = page.getByRole('button', { name: `Categoria e nota: ${name}` }).first()
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  return page.getByRole('combobox', { name: `Categoria de ${name}` })
}

/** Desfaz a importação do arquivo, no histórico da tela de importação. */
export async function undoImport(page: Page, filename: string, rows: number) {
  const entry = page.getByRole('listitem').filter({ hasText: filename })
  await openItem(page, filename)
  await entry.getByRole('button', { name: 'Desfazer' }).click()
  await entry.getByRole('button', { name: 'Sim, desfazer' }).click()
  await expect(page.getByText(`Importação desfeita: ${rows} lançamento(s) removido(s).`)).toBeVisible()
  await expect(entry).toHaveCount(0)
}
