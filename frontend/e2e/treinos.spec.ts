import { expect, test, type Page } from '@playwright/test'
import { logIn } from './login.ts'

// O celular do dono: é onde o registro acontece.
test.use({ viewport: { width: 375, height: 812 } })

const api = <T>(page: Page, path: string, method = 'GET') =>
  page.evaluate(
    async ([url, verb]) => {
      const response = await fetch(url, { method: verb })
      return response.status === 204 ? null : ((await response.json()) as unknown)
    },
    [`/api${path}`, method] as const,
  ) as Promise<T>

interface Workouts {
  workouts: { id: string; title: string; sets: { reps: number; weight_kg: string | null }[] }[]
}

test('treino: criar ficha, registrar com o servidor caindo no meio e conferir um treino só', async ({ page }) => {
  await logIn(page)
  await page.getByRole('button', { name: /Módulo/ }).click()
  await page.getByRole('link', { name: 'Treinos' }).click()

  await page.getByRole('link', { name: 'Fichas' }).click()
  await page.getByRole('button', { name: 'Nova ficha' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Treino E2E')
  await page.getByLabel('Exercício', { exact: true }).fill('Supino E2E')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await page.getByLabel('Séries de Supino E2E').fill('2')
  await page.getByRole('button', { name: 'Salvar ficha' }).click()
  await expect(page.getByRole('button', { name: /Treino E2E/ })).toBeVisible()

  await page.getByRole('link', { name: 'Hoje' }).click()
  await page.getByRole('button', { name: 'Treino E2E' }).click()
  // Exercício nunca feito: campos vazios.
  await page.getByLabel('Repetições (reps)').fill('10')
  await page.getByLabel('Carga (kg)').fill('42,5')
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText('✓ enviada')).toBeVisible()

  // A API some no meio do treino: a série 2 fica no aparelho.
  await page.route('**/api/workouts/**', (route) => route.abort())
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText('salva no aparelho')).toBeVisible()
  await expect(page.getByText('1 treino não enviado')).toBeVisible()

  await page.unroute('**/api/workouts/**')
  await page.getByRole('button', { name: 'Enviar agora' }).click()
  await expect(page.getByText('✓ enviada')).toHaveCount(2)
  await page.reload()
  await expect(page.getByText('✓ enviada')).toHaveCount(2)

  const { workouts } = await api<Workouts>(page, '/workouts')
  expect(workouts).toHaveLength(1)
  expect(workouts[0].sets.map((s) => s.weight_kg)).toEqual(['42.50', '42.50'])

  await page.getByRole('button', { name: '← Hoje' }).click()
  await page.getByRole('button', { name: 'Atividade avulsa' }).click()
  await page.getByLabel('Nome da atividade').fill('Corrida E2E')
  await page.getByRole('button', { name: '30', exact: true }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Corrida E2E registrado.')).toBeVisible()
  await expect.poll(async () => (await api<Workouts>(page, '/workouts')).workouts.length).toBe(2)

  // Nada fica para as outras jornadas.
  for (const { id } of (await api<Workouts>(page, '/workouts')).workouts) await api(page, `/workouts/${id}`, 'DELETE')
  const templates = await api<{ id: string }[]>(page, '/workouts/templates')
  for (const { id } of templates) await api(page, `/workouts/templates/${id}`, 'DELETE')
})
