import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CitizenBannerCarousel } from '../components/CitizenBannerCarousel'

describe('CitizenBannerCarousel', () => {
  afterEach(() => vi.useRealTimers())

  it('renders the first banner and links slides to their existing routes', () => {
    render(
      <MemoryRouter>
        <CitizenBannerCarousel />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'Your Voice. A Better City.' })).toHaveAttribute(
      'href',
      '/submit-grievance',
    )
    expect(screen.getByRole('button', { name: 'Next banner' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous banner' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go to banner 1' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('moves both slides together and ignores navigation while the animation is active', () => {
    vi.useFakeTimers()
    const { container } = render(
      <MemoryRouter>
        <CitizenBannerCarousel />
      </MemoryRouter>,
    )

    const next = screen.getByRole('button', { name: 'Next banner' })
    fireEvent.click(next)
    fireEvent.click(next)

    expect(container.querySelector('[data-slide-position="previous"]')?.getAttribute('style')).toContain('slide-out-to-left')
    expect(screen.getByRole('link', { name: 'Speak Your Language. We Listen.' })).toHaveAttribute(
      'href',
      '/citizen/voice-companion',
    )
    expect(screen.getByRole('link', { name: 'Speak Your Language. We Listen.' }).getAttribute('style')).toContain('slide-in-from-right')
    expect(screen.getByRole('button', { name: 'Go to banner 2' })).toHaveAttribute('aria-pressed', 'true')

    act(() => vi.advanceTimersByTime(500))
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('wraps 4 to 1 and 1 to 4 with simultaneous directional slides', () => {
    vi.useFakeTimers()
    const { container } = render(
      <MemoryRouter>
        <CitizenBannerCarousel />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Go to banner 4' }))
    act(() => vi.advanceTimersByTime(500))

    fireEvent.click(screen.getByRole('button', { name: 'Next banner' }))
    expect(container.querySelector('[data-slide-position="previous"]')?.getAttribute('style')).toContain('slide-out-to-left')
    expect(screen.getByRole('link', { name: 'Your Voice. A Better City.' }).getAttribute('style')).toContain('slide-in-from-right')
    act(() => vi.advanceTimersByTime(500))
    expect(screen.getAllByRole('link')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Previous banner' }))
    expect(container.querySelector('[data-slide-position="previous"]')?.getAttribute('style')).toContain('slide-out-to-right')
    expect(screen.getByRole('link', { name: 'From Complaint to Resolution.' }).getAttribute('style')).toContain('slide-in-from-left')
    act(() => vi.advanceTimersByTime(500))
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('auto-advances every five seconds and pauses while hovered', () => {
    vi.useFakeTimers()
    render(
      <MemoryRouter>
        <CitizenBannerCarousel />
      </MemoryRouter>,
    )

    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByRole('button', { name: 'Go to banner 2' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.mouseEnter(screen.getByRole('region', { name: 'Citizen services' }))
    act(() => vi.advanceTimersByTime(10000))
    expect(screen.getByRole('button', { name: 'Go to banner 2' })).toHaveAttribute('aria-pressed', 'true')
  })
})
