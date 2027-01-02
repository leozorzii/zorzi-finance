// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { Line } from './charts'
import { healthModule } from './health/module'
import { nutritionModule } from './nutrition/module'
import { studyModule } from './study/module'
import TrainingBlocks from './training/blocks'
import LoadSuggestion from './training/suggestion'

// Um caso por tela: o endereço, o título e o botão que salvaria.
const SCREENS = [
  [healthModule, '/saude', 'Saúde', 'Salvar peso'],
  [nutritionModule, '/nutricao', 'Nutrição', 'Salvar'],
  [nutritionModule, '/nutricao/historico', 'Histórico de refeições', 'Repetir'],
  [nutritionModule, '/nutricao/favoritos', 'Favoritos', 'Criar favorito'],
  [studyModule, '/estudos/materias', 'Matérias', 'Criar matéria'],
  [studyModule, '/estudos/sessoes', 'Sessões', /^Excluir sessão/],
] as const

const network = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', network)
  vi.spyOn(Storage.prototype, 'setItem')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('cronômetro fictício', () => {
  it('conta a partir de zero e avisa ao parar, sem guardar nada', async () => {
    const user = userEvent.setup()
    renderApp(
      <Suspense fallback={null}>
        <studyModule.Routes />
      </Suspense>,
      '/estudos',
    )
    await screen.findByRole('button', { name: /^Continuar / })
    expect(screen.queryByRole('button', { name: 'Parar e salvar' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Iniciar Inglês' }))
    const stop = screen.getByRole('button', { name: 'Parar e salvar' })
    expect(screen.getByRole('region', { name: 'Cronômetro' })).toHaveTextContent('Inglês00:00:00')
    await user.click(stop)

    expect(screen.getByRole('status')).toHaveTextContent('nada é salvo')
    expect(screen.getByRole('button', { name: /^Continuar / })).toBeEnabled()
    expect(network).not.toHaveBeenCalled()
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })
})

describe('cronômetro fictício em andamento', () => {
  it('não troca de matéria sem a pessoa parar ou descartar', async () => {
    const user = userEvent.setup()
    renderApp(
      <Suspense fallback={null}>
        <studyModule.Routes />
      </Suspense>,
      '/estudos',
    )
    await user.click(await screen.findByRole('button', { name: 'Iniciar Inglês' }))
    const timer = screen.getByRole('region', { name: 'Cronômetro' })

    for (const button of screen.getAllByRole('button', { name: /^Iniciar / })) expect(button).toBeDisabled()
    expect(timer).toHaveTextContent('Para iniciar outra matéria, pare e salve ou descarte esta.')
    expect(timer).toHaveTextContent('Inglês')

    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    for (const button of screen.getAllByRole('button', { name: /^Iniciar / })) expect(button).toBeEnabled()
    expect(screen.queryByRole('status', { name: /nada é salvo/ })).not.toBeInTheDocument()
  })
})

describe('gráfico de peso', () => {
  it('posiciona pela data e escreve todos os valores', () => {
    const point = (daysAgo: number, value: number) => ({ daysAgo, value, label: `há ${daysAgo}`, text: `${value} kg` })
    const { container } = render(<Line name="Peso" points={[point(30, 70), point(27, 71), point(0, 72)]} />)

    const [a, b, c] = [...container.querySelectorAll('circle')].map((circle) => Number(circle.getAttribute('cx')))
    expect((b - a) / (c - a)).toBeCloseTo(0.1)
    expect(screen.getByRole('list', { name: 'Valores de Peso' })).toHaveTextContent('há 27: 71 kg')
  })

  it('aceita um ponto só', () => {
    const { container } = render(<Line name="Peso" points={[{ daysAgo: 3, value: 70, label: 'x', text: '70 kg' }]} />)
    expect(container.querySelector('circle')).toHaveAttribute('cx', '150')
  })
})

describe('blocos fictícios de treino', () => {
  it('não há nenhum na tela de Hoje', () => {
    const { container } = renderApp(<TrainingBlocks />, '/treinos')
    expect(container).toBeEmptyDOMElement()
  })

  it('a carga sugerida é só texto, com o selo', () => {
    renderApp(<LoadSuggestion exercise="Supino reto" />)
    expect(screen.getByText('40 kg')).toBeInTheDocument()
    expect(screen.getByText('Dados fictícios')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    cleanup()

    const { container } = renderApp(<LoadSuggestion exercise="Exercício sem histórico" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('mostram o ritmo no histórico e não aparecem nas outras telas', () => {
    renderApp(<TrainingBlocks />, '/treinos/historico')
    expect(screen.getByRole('region', { name: 'Corridas e caminhadas' })).toHaveTextContent('5,2 km')
    cleanup()

    const { container } = renderApp(<TrainingBlocks />, '/treinos/fichas')
    expect(container).toBeEmptyDOMElement()
  })
})

describe.each(SCREENS)('tela fictícia %#', (module, address, title, save) => {
  const open = (route: string) =>
    renderApp(
      <Suspense fallback={null}>
        <module.Routes />
      </Suspense>,
      route,
    )

  it('avisa que os dados são fictícios e que nada é salvo, sem rede nem armazenamento', async () => {
    const user = userEvent.setup()
    open(address)

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.getByText('Dados fictícios')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: save })[0])
    expect(screen.getByRole('status')).toHaveTextContent('nada é salvo')
    expect(network).not.toHaveBeenCalled()
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('tem página não encontrada', () => {
    open(`${module.home}/nada`)

    expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument()
  })
})
