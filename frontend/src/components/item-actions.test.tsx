// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { ConfirmButton } from './confirm-button'
import { ItemActions } from './item-actions'

afterEach(cleanup)

test('as ações ficam fechadas até abrir o item', async () => {
  render(
    <ItemActions item="Academia">
      <button type="button">Encerrar</button>
    </ItemActions>,
  )
  const summary = screen.getByLabelText('Opções de Academia')
  const details = summary.closest('details')!
  expect(details.open).toBe(false)
  await userEvent.click(summary)
  expect(details.open).toBe(true)
})

test('fechar o item encerra a confirmação que ficou aberta', async () => {
  render(
    <ItemActions item="Moradia">
      <ConfirmButton label="Excluir" question="Excluir?" confirmLabel="Sim, excluir" onConfirm={vi.fn()} />
    </ItemActions>,
  )
  const summary = screen.getByLabelText('Opções de Moradia')
  await userEvent.click(summary)
  await userEvent.click(screen.getByRole('button', { name: 'Excluir' }))
  await userEvent.click(summary)
  await userEvent.click(summary)

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Sim, excluir' })).toBeNull())
})
