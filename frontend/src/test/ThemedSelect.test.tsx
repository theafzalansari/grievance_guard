import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ThemedSelect } from '../components/ThemedSelect'

describe('ThemedSelect', () => {
  it('renders accessible options and forwards a selected option value', () => {
    const onChange = vi.fn()
    render(
      <ThemedSelect id="priority-select" aria-label="Priority" value="medium" onChange={onChange}>
        <option value="low" data-dot-color="#059669">LOW</option>
        <option value="medium" data-dot-color="#d97706">MEDIUM</option>
        <option value="high" data-dot-color="#ea580c">HIGH</option>
      </ThemedSelect>,
    )

    const trigger = screen.getByRole('combobox', { name: 'Priority' })
    expect(trigger).toHaveAttribute('id', 'priority-select')
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(trigger)
    expect(screen.getByRole('listbox', { name: 'Priority options' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'MEDIUM' })).toHaveAttribute('aria-selected', 'true')
    const lowDot = screen.getByRole('option', { name: 'LOW' }).querySelector('[aria-hidden="true"]')
    expect(lowDot).not.toBeNull()
    expect(lowDot!)
      .toHaveStyle({ backgroundColor: '#059669' })

    fireEvent.click(screen.getByRole('option', { name: 'HIGH' }))
    expect(onChange).toHaveBeenCalledWith({ target: { value: 'high' } })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('supports keyboard navigation, selection, and Escape to close', () => {
    const onChange = vi.fn()
    render(
      <ThemedSelect aria-label="Mode" value="one" onChange={onChange}>
        <option value="one">One</option>
        <option value="two">Two</option>
        <option value="three">Three</option>
      </ThemedSelect>,
    )

    const trigger = screen.getByRole('combobox', { name: 'Mode' })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(trigger, { key: 'End' })
    expect(trigger).toHaveAttribute('aria-activedescendant', expect.stringContaining('option-2'))
    fireEvent.keyDown(trigger, { key: 'Home' })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith({ target: { value: 'two' } })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('accepts dot-colored options through the reusable option API', () => {
    render(
      <ThemedSelect
        aria-label="Priority filter"
        value="high"
        options={[
          { value: 'high', label: 'High', dotColor: '#ea580c' },
        ]}
      />,
    )

    fireEvent.click(screen.getByRole('combobox', { name: 'Priority filter' }))
    const option = screen.getByRole('option', { name: 'High' })
    expect(option.querySelector('[aria-hidden="true"]')).toHaveStyle({ backgroundColor: '#ea580c' })
  })
})
