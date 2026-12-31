import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PriorityBadge } from '../components/PriorityBadge'

describe('PriorityBadge', () => {
  it.each([
    ['CRITICAL', 'bg-red-50', 'bg-red-500'],
    ['hIgH', 'bg-orange-50', 'bg-orange-500'],
    ['MeDiUm', 'bg-amber-50', 'bg-amber-500'],
    ['LOW', 'bg-emerald-50', 'bg-emerald-500'],
  ])('uses the matching color for %s (case-insensitive)', (priority, colorClass, dotClass) => {
    const { container } = render(<PriorityBadge priority={priority} />)
    expect(screen.getByText(priority)).toHaveClass(colorClass)
    expect(container.querySelector(`.${dotClass}`)).not.toBeNull()
  })

  it.each([
    ['urgent', 'bg-red-50'],
    ['P1', 'bg-red-50'],
    ['p2', 'bg-orange-50'],
    ['normal', 'bg-amber-50'],
    ['p3', 'bg-amber-50'],
    ['p4', 'bg-emerald-50'],
  ])('maps alias %s to its priority color', (priority, colorClass) => {
    render(<PriorityBadge priority={priority} />)
    expect(screen.getByText(priority)).toHaveClass(colorClass)
  })

  it('uses a warm neutral fallback for unknown or missing priorities', () => {
    const { rerender } = render(<PriorityBadge priority="unclassified" />)
    expect(screen.getByText('unclassified')).toHaveClass('border-[var(--color-hairline)]')
    expect(screen.getByText('unclassified')).not.toHaveClass('bg-red-50', 'bg-orange-50', 'bg-amber-50', 'bg-emerald-50')
    rerender(<PriorityBadge />)
    expect(screen.getByText('Unknown')).toHaveClass('border-[var(--color-hairline)]')
  })
})
