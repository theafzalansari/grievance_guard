import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Soundwave } from '../components/animated'

describe('Soundwave', () => {
  const originalMatchMedia = window.matchMedia
  const originalAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    ;(window as unknown as { AudioContext?: unknown }).AudioContext = originalAudioContext
    vi.restoreAllMocks()
  })

  it('renders the requested barCount and safely falls back to CSS animation in jsdom without AudioContext', () => {
    ;(window as unknown as { AudioContext?: unknown }).AudioContext = undefined

    const { container } = render(<Soundwave active barCount={7} />)
    const wrapper = container.querySelector('[data-soundwave-state="active"]')
    expect(wrapper).toBeTruthy()

    const bars = wrapper?.querySelectorAll('span')
    expect(bars?.length).toBe(7)
    expect(bars?.[0]?.className).toContain('gg-soundwave-bar-active')
  })

  it('renders calm static bars under prefers-reduced-motion', () => {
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

    const { container } = render(<Soundwave active barCount={5} />)
    const bars = container.querySelectorAll('[data-soundwave-state="active"] span')
    expect(bars.length).toBe(5)
    expect(bars[0].className).not.toContain('gg-soundwave-bar-active')
  })

  it('connects AnalyserNode when stream and AudioContext are provided and cleans up on unmount', () => {
    const close = vi.fn().mockResolvedValue(undefined)
    const disconnectSource = vi.fn()
    const disconnectAnalyser = vi.fn()
    const connect = vi.fn()

    let createdCount = 0
    class MockAudioContext {
      state = 'running'
      close = close
      constructor() {
        createdCount += 1
      }
      createMediaStreamSource = vi.fn(() => ({ connect, disconnect: disconnectSource }))
      createAnalyser = vi.fn(() => ({
        fftSize: 64,
        smoothingTimeConstant: 0.78,
        frequencyBinCount: 32,
        getByteFrequencyData: vi.fn(),
        disconnect: disconnectAnalyser,
      }))
    }

    ;(window as unknown as { AudioContext?: unknown }).AudioContext = MockAudioContext

    const fakeStream = {} as MediaStream
    const { unmount } = render(<Soundwave active stream={fakeStream} barCount={6} />)

    expect(createdCount).toBe(1)
    expect(connect).toHaveBeenCalledTimes(1)

    unmount()
    expect(disconnectSource).toHaveBeenCalledTimes(1)
    expect(disconnectAnalyser).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)
  })
})
