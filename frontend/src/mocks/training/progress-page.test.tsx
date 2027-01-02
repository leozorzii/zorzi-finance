// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import TrainingProgress from './progress-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Progresso', () => {
  it('mostra o selo, o rank dos quatro levantamentos e não chama a API', () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    renderApp(<TrainingProgress />, '/treinos/progresso')

    expect(screen.getByText('Dados fictícios')).toBeInTheDocument()
    const ranks = within(screen.getByRole('region', { name: 'Rank' })).getAllByRole('listitem')
    expect(ranks).toHaveLength(4)
    expect(ranks.map((item) => item.textContent).join(' ')).toMatch(/Prata.*Bronze|Bronze.*Prata/s)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('destaca o próximo rank e traz o que saiu de Hoje', async () => {
    const user = userEvent.setup()
    renderApp(<TrainingProgress />, '/treinos/progresso')

    expect(screen.getByRole('region', { name: 'Próximo rank' })).toHaveTextContent(/Desenvolvimento: Prata\s*Faltam 3,5 kg/)
    expect(screen.getByRole('region', { name: 'Marcas pessoais' })).toHaveTextContent('Supino reto')
    expect(screen.getByRole('region', { name: 'Evolução de carga' })).toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: 'Distância (km)' }), '5')
    expect(screen.getByRole('form', { name: 'Corrida ou caminhada' })).toHaveTextContent('Ritmo: 6:00 /km')
    await user.click(screen.getByRole('button', { name: 'Salvar atividade' }))
    expect(screen.getByRole('status')).toHaveTextContent('nada é salvo')
  })

  it('um peso informado avisa que nada é salvo, e emagrecer não muda o rank', async () => {
    const user = userEvent.setup()
    renderApp(<TrainingProgress />, '/treinos/progresso')
    const ranks = () => screen.getByRole('region', { name: 'Rank' }).textContent
    const before = ranks()

    await user.type(screen.getByLabelText('Peso de hoje (kg)'), '50')
    await user.click(screen.getByRole('button', { name: 'Usar' }))

    expect(screen.getByText('Última pesagem: 50 kg')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('nada é salvo')
    expect(ranks()).toBe(before)
  })
})
