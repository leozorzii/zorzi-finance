// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { financeModule } from '@/components/modules/finance'
import { fakeModule } from '@/test/fake-module'
import { renderApp } from '@/test/render-app'
import { ModuleSwitcher } from './module-switcher'

afterEach(cleanup)

const modules = [financeModule, fakeModule()]
const button = () => screen.getByRole('button', { name: /Módulo/ })

describe('ModuleSwitcher', () => {
  it('não aparece enquanto só existe um módulo', () => {
    renderApp(<ModuleSwitcher modules={[financeModule]} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('mostra o módulo ativo e leva à página inicial dos outros', async () => {
    const user = userEvent.setup()
    renderApp(<ModuleSwitcher modules={modules} />, '/metas')
    expect(button()).toHaveAccessibleName('Módulo: Finanças')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()

    await user.click(button())
    expect(screen.getByRole('link', { name: 'Finanças' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: 'Treinos' })).toHaveAttribute('href', '/treinos')

    await user.click(screen.getByRole('link', { name: 'Treinos' }))
    expect(button()).toHaveAccessibleName('Módulo: Treinos')
    expect(button()).toHaveAttribute('aria-expanded', 'false')
  })

  it('fecha com Esc, devolvendo o foco, e ao clicar fora', async () => {
    const user = userEvent.setup()
    renderApp(<ModuleSwitcher modules={modules} />)

    await user.click(button())
    await user.keyboard('{Escape}')
    expect(button()).toHaveAttribute('aria-expanded', 'false')
    expect(button()).toHaveFocus()

    await user.click(button())
    await user.click(document.body)
    expect(button()).toHaveAttribute('aria-expanded', 'false')
  })
})
