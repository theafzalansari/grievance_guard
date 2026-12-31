import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NumberTicker } from '../components/animated'

describe('NumberTicker', () => {
  const originalIO = globalThis.IntersectionObserver
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    globalThis.IntersectionObserver = originalIO
    window.matchMedia = originalMatchMedia
    vi.restoreAllMocks()
  })

  it('renders target value statically when IntersectionObserver is unavailable', () => {
    // @ts-expect-error simulating jsdom environment without IntersectionObserver
    globalThis.IntersectionObserver = undefined

    render(<NumberTicker value={800} prefix="$" suffix="+" decimals={1} className="custom-kpi" />)
    const el = screen.getByText('$800.0+')
    expect(el).toBeTruthy()
    expect(el.className).toContain('tabular-nums')
    expect(el.className).toContain('custom-kpi')
  })

  it('respects prefers-reduced-motion and renders target value immediately', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    const observe = vi.fn()
    globalThis.IntersectionObserver = class {
      observe = observe
      disconnect = vi.fn()
      unobserve = vi.fn()
    } as unknown as typeof IntersectionObserver

    render(<NumberTicker value={42} suffix="%" />)
    expect(screen.getByText('42%')).toBeTruthy()
    expect(observe).not.toHaveBeenCalled()
  })

  it('counts up once on intersection and disconnects observer', () => {
    let callback: IntersectionObserverCallback | null = null
    const disconnect = vi.fn()
    const observe = vi.fn()

    globalThis.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback) {
        callback = cb
      }
      observe = observe
      disconnect = disconnect
      unobserve = vi.fn()
    } as unknown as typeof IntersectionObserver

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(performance.now() + 1500)
      return 1
    })

    render(<NumberTicker value={20} />)
    expect(screen.getByText('0')).toBeTruthy()
    expect(observe).toHaveBeenCalledTimes(1)

    act(() => {
      callback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )
    })

    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(screen.getByText('20')).toBeTruthy()
    rafSpy.mockRestore()
  })
})
