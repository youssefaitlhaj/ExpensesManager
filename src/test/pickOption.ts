import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/** Picks `option` (its visible text) from the themed Select labelled `label`. */
export async function pickOption(user: Pick<UserEvent, 'click'>, label: string, option: string | RegExp) {
  await user.click(screen.getByRole('combobox', { name: label }))
  await user.click(screen.getByRole('option', { name: option }))
}
