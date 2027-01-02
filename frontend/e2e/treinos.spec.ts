import { expect, test, type Page } from '@playwright/test'
import { openItem } from './helpers.ts'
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

test('treino: ficha, registro com o servidor caindo, semana, anéis e histórico', async ({ page }) => {
  await logIn(page)
  await page.getByRole('button', { name: /Módulo/ }).click()
  await page.getByRole('link', { name: 'Treinos' }).click()

  await page.getByRole('link', { name: 'Fichas' }).click()
  await page.getByRole('button', { name: 'Nova ficha' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Treino E2E')
  await page.getByLabel('Exercício', { exact: true }).fill('Supino E2E')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await page.getByLabel('Séries de Supino E2E').fill('2')
  // Um segundo exercício, só cadastrado: vai ser acrescentado depois, na correção.
  await page.getByLabel('Exercício', { exact: true }).fill('Remada E2E')
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await page.getByRole('button', { name: 'Tirar Remada E2E' }).click()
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

  await page.getByRole('button', { name: 'Concluir', exact: true }).click()
  await page.getByRole('button', { name: 'Concluir treino' }).click()
  await expect(page.getByText('Treino E2E concluído.')).toBeVisible()
  await page.getByRole('button', { name: 'Atividade avulsa' }).click()
  await page.getByLabel('Nome da atividade').fill('Corrida E2E')
  await page.getByRole('button', { name: '30', exact: true }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Corrida E2E registrado.')).toBeVisible()
  await expect.poll(async () => (await api<Workouts>(page, '/workouts')).workouts.length).toBe(2)

  // Semana: sem nada previsto, Hoje convida a montar; depois os anéis contam contra ela.
  await page.getByRole('link', { name: 'Montar a semana' }).click()
  const weekday = await page.evaluate(() => {
    const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(new Date())
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(day)
  })
  const names = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
  await page.getByLabel(names[weekday]).selectOption({ label: 'Treino E2E' })
  await page.getByRole('button', { name: 'Salvar semana' }).click()
  await expect(page.getByText('Semana salva.')).toBeVisible()
  await page.getByRole('link', { name: 'Hoje' }).click()
  const rings = page.getByRole('region', { name: 'Resumo da semana' })
  await expect(rings).toContainText('Musculação1 de 1')
  await expect(rings).toContainText('Hoje2 de 2')
  await expect(rings).toContainText('Atividade1 treino')

  // Histórico: exercício, correção e exclusão.
  await page.getByRole('link', { name: 'Histórico' }).click()
  await page.getByRole('button', { name: /Treino E2E/ }).click()
  await page.getByRole('button', { name: 'Supino E2E' }).click()
  await expect(page.getByText('10 × 42,5 kg · 10 × 42,5 kg')).toBeVisible()
  await page.getByRole('button', { name: '← Voltar' }).click()
  await page.getByRole('button', { name: 'Corrigir' }).click()
  await page.getByRole('group', { name: 'Supino E2E, série 2' }).getByLabel('Carga (kg)').fill('45')
  await page.getByRole('combobox', { name: '+ exercício' }).selectOption({ label: 'Remada E2E' })
  const added = page.getByRole('group', { name: 'Remada E2E, série 1' })
  await added.getByLabel('Repetições (reps)').fill('12')
  await added.getByLabel('Carga (kg)').fill('30')
  await page.getByRole('button', { name: 'Salvar correção' }).click()
  await expect(page.getByText('10 × 42,5 kg · 10 × 45 kg')).toBeVisible()
  await expect(page.getByText('12 × 30 kg')).toBeVisible()

  // Renomear e arquivar: o histórico mostra o nome novo, e o arquivado deixa de ser oferecido.
  await page.getByRole('link', { name: 'Fichas' }).click()
  await page.getByRole('button', { name: 'Gerenciar exercícios' }).click()
  await openItem(page, 'Remada E2E')
  await page.getByRole('button', { name: 'Renomear Remada E2E' }).click()
  await page.getByLabel('Novo nome de Remada E2E').fill('Supino E2E')
  await page.getByRole('button', { name: 'Salvar nome' }).click()
  await expect(page.getByRole('alert')).toContainText('Já existe')
  await page.getByLabel('Novo nome de Remada E2E').fill('Remada curvada E2E')
  await page.getByRole('button', { name: 'Salvar nome' }).click()
  await openItem(page, 'Remada curvada E2E')
  await page.getByRole('button', { name: 'Arquivar Remada curvada E2E' }).click()
  await expect(page.getByRole('button', { name: 'Reativar Remada curvada E2E' })).toBeVisible()
  await page.getByRole('link', { name: 'Histórico' }).click()
  await page.getByRole('button', { name: /Treino E2E/ }).click()
  await expect(page.getByRole('button', { name: 'Remada curvada E2E' })).toBeVisible()
  await page.getByRole('button', { name: 'Excluir treino' }).click()
  await page.getByRole('button', { name: 'Sim, excluir' }).click()
  await expect(page.getByText('Treino excluído.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Treino E2E/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Corrida E2E/ })).toBeVisible()

  // Nada fica para as outras jornadas.
  for (const { id } of (await api<Workouts>(page, '/workouts')).workouts) await api(page, `/workouts/${id}`, 'DELETE')
  const templates = await api<{ id: string }[]>(page, '/workouts/templates')
  for (const { id } of templates) await api(page, `/workouts/templates/${id}`, 'DELETE')
  // Excluir a ficha já devolve o dia para descanso.
})
