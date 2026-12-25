import { render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnimatedBeam } from '../components/animated'

function BeamHarness() {
  const containerRef = useRef<HTMLDivElement>(null)
  const fromRef = useRef<HTMLDivElement>(null)
  const toRef = useRef<HTMLDivElement>(null)

  return (
    <div ref={containerRef} style={{ position: 'relative', width: 400, height: 100 }}>
      <div ref={fromRef}>From</div>
      <div ref={toRef}>To</div>
      <AnimatedBeam containerRef={containerRef} fromRef={fromRef} toRef={toRef} />
    </div>
  )
}

describe('AnimatedBeam', () => {
  const originalRO = globalThis.ResizeObserver
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    globalThis.ResizeObserver = originalRO
    window.matchMedia = originalMatchMedia
    vi.restoreAllMocks()
  })

  it('renders SVG connector safely when ResizeObserver is unavailable in jsdom', () => {
    // @ts-expect-error simulating jsdom without ResizeObserver
    globalThis.ResizeObserver = undefined

    const { container } = render(<BeamHarness />)
    const svg = container.querySelector('svg[data-animated-beam="true"]')
    expect(svg).toBeTruthy()
    const paths = svg?.querySelectorAll('path')
    expect(paths?.length).toBe(2)
  })

  it('renders static hairline only under prefers-reduced-motion', () => {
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

    const { container } = render(<BeamHarness />)
    const svg = container.querySelector('svg[data-animated-beam="true"]')
    expect(svg?.getAttribute('data-reduced-motion')).toBe('true')
    const paths = svg?.querySelectorAll('path')
    expect(paths?.length).toBe(1)
  })
})
