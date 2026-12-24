import { fireEvent } from '@testing-library/react'
export type UserClicker = { click: (element: Element) => Promise<unknown> }

export function findThemedOption(value: string): HTMLElement {
  const openListbox = document.querySelector('[role="listbox"][aria-hidden="false"]')
  const option = Array.from(openListbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
    .find((candidate) => candidate.dataset.value === value)
  if (!option) {
    const values = Array.from(openListbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
      .map((candidate) => candidate.dataset.value)
    throw new Error(`Could not find the open themed option with value ${value}; found ${values.join(', ')}`)
  }
  return option
}

export async function selectThemedOption(user: UserClicker, control: Element, value: string) {
  await user.click(control)
  await user.click(findThemedOption(value))
}

export function selectThemedOptionByClick(control: Element, value: string) {
  fireEvent.click(control)
  fireEvent.click(findThemedOption(value))
}
