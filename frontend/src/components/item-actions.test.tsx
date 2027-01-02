// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test } from 'vitest'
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
