// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { healthModule } from './health/module'
import { nutritionModule } from './nutrition/module'
import { studyModule } from './study/module'
import TrainingBlocks from './training/blocks'
import TrainingProgress from './training/progress-page'

// Por tela: o endereço, como renderizar e o texto da primeira visita e do período sem registros.
const route = ({ Routes }: { Routes: typeof healthModule.Routes }) => (
  <Suspense key="route" fallback={null}>
    <Routes />
  </Suspense>
)
const SCREENS = [
  ['/saude', route(healthModule), /Nada registrado ainda/, /nos últimos 30 dias\./],
  ['/nutricao', route(nutritionModule), /Nenhuma refeição ainda/, /Nenhuma refeição hoje/],
  ['/nutricao/historico', route(nutritionModule), /registrada ainda/, /nos dias anteriores/],
  ['/nutricao/favoritos', route(nutritionModule), /Nenhum favorito ainda/, /favorito usado neste período/],
  ['/estudos', route(studyModule), /Nenhuma matéria ainda/, /Nenhum tempo marcado/],
  ['/estudos/materias', route(studyModule), /Crie a primeira/, /matéria ativa neste período/],
  ['/estudos/sessoes', route(studyModule), /Nenhuma sessão ainda/, /Nenhuma sessão neste período/],
  ['/treinos/progresso', <TrainingProgress key="p" />, /Nenhum treino ainda/, /não se perdem/],
  ['/treinos', <TrainingBlocks key="h" />, /Nenhum treino com carga ainda/, /com carga neste período/],
  ['/treinos/historico', <TrainingBlocks key="o" />, /caminhada registrada ainda/, /caminhada neste período/],
] as const

const network = vi.fn()

beforeEach(() => vi.stubGlobal('fetch', network))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe.each(SCREENS)('estados de %s', (path, ui, first, none) => {
  it.each([
    ['primeira', first],
    ['vazio', none],
    ['carregando', /Carregando…/],
    ['erro', /Não foi possível carregar/],
    ['offline', /Sem conexão com o servidor/],
  ])('%s', async (scenario, text) => {
    renderApp(ui, `${path}?cenario=${scenario}`)

    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByText('Dados fictícios')).toBeInTheDocument()
    expect(screen.getByLabelText('Cenário')).toHaveValue(scenario)
    expect(network).not.toHaveBeenCalled()
  })

  it('volta aos dados ao tentar de novo', async () => {
    const user = userEvent.setup()
    renderApp(ui, `${path}?cenario=offline`)

    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }))

    expect(screen.getByLabelText('Cenário')).toHaveValue('dados')
    expect(screen.queryByText(/Sem conexão com o servidor/)).not.toBeInTheDocument()
  })
})

describe('Progresso com dados faltando', () => {
  it('sem peso corporal pede o peso', () => {
    renderApp(<TrainingProgress />, '/treinos/progresso?cenario=sem-peso')
    expect(screen.getByRole('region', { name: 'Rank' })).toHaveTextContent('Informe o peso para ver o rank.')
  })

  it('sem séries que sirvam diz isso no rank e nas marcas', () => {
    renderApp(<TrainingProgress />, '/treinos/progresso?cenario=poucas-series')
    expect(screen.getByRole('region', { name: 'Rank' })).toHaveTextContent('Faltam séries com carga')
    expect(screen.getByRole('region', { name: 'Marcas pessoais' })).toHaveTextContent('Ainda sem séries suficientes')
  })
})
