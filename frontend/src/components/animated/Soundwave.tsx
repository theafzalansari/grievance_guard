import { useEffect, useMemo, useRef, useState } from 'react'

export interface SoundwaveProps {
  active: boolean
  stream?: MediaStream | null
  barCount?: number
  className?: string
}

const SOUNDWAVE_CSS = `
@keyframes gg-soundwave-bar {
  0%, 100% { transform: scaleY(0.24); }
  50% { transform: scaleY(0.95); }
}
.gg-soundwave-bar-active {
  animation-name: gg-soundwave-bar;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gg-soundwave-bar-active {
    animation: none !important;
  }
}
`

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    AudioContext?: new () => AudioContext
    webkitAudioContext?: new () => AudioContext
  }
  const Ctor = w.AudioContext ?? w.webkitAudioContext
  return typeof Ctor === 'function' ? Ctor : null
}

function getRestingHeight(index: number, count: number): number {
  if (count <= 1) return 0.45
  const mid = (count - 1) / 2
  const dist = Math.abs(index - mid) / Math.max(mid, 1)
  return Number((0.26 + (1 - dist) * 0.34).toFixed(2))
}

export function Soundwave({
  active,
  stream = null,
  barCount = 9,
  className,
}: SoundwaveProps) {
  const safeCount = Math.max(3, Math.min(32, Math.floor(barCount)))
  const barRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [usingLiveAudio, setUsingLiveAudio] = useState(false)
  const reducedMotion = prefersReducedMotion()

  const barIndices = useMemo(
    () => Array.from({ length: safeCount }, (_, i) => i),
    [safeCount],
  )

  useEffect(() => {
    if (!active || !stream || reducedMotion) {
      setUsingLiveAudio(false)
      return
    }

    const AudioCtx = getAudioContextConstructor()
    if (!AudioCtx || typeof requestAnimationFrame === 'undefined') {
      setUsingLiveAudio(false)
      return
    }

    let ctx: AudioContext | null = null
    let source: MediaStreamAudioSourceNode | null = null
    let analyser: AnalyserNode | null = null
    let rafId: number | null = null
    let cancelled = false

    try {
      ctx = new AudioCtx()
      if (typeof ctx.createMediaStreamSource !== 'function' || typeof ctx.createAnalyser !== 'function') {
        void ctx.close?.().catch?.(() => undefined)
        setUsingLiveAudio(false)
        return
      }

      source = ctx.createMediaStreamSource(stream)
      analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.78
      source.connect(analyser)

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void ctx.resume().catch(() => undefined)
      }

      const dataArray = new Uint8Array(analyser.frequencyBinCount)
      setUsingLiveAudio(true)

      const tick = () => {
        if (cancelled || !analyser) return
        analyser.getByteFrequencyData(dataArray)
        const binCount = dataArray.length

        for (let i = 0; i < safeCount; i++) {
          const el = barRefs.current[i]
          if (!el) continue
          const binIndex = Math.min(
            binCount - 1,
            Math.floor(((i + 0.5) / safeCount) * Math.max(1, binCount * 0.75)),
          )
          const level = (dataArray[binIndex] ?? 0) / 255
          const scale = Math.max(0.18, Math.min(1, 0.2 + level * 0.85))
          el.style.transform = `scaleY(${scale.toFixed(3)})`
        }

        rafId = requestAnimationFrame(tick)
      }

      rafId = requestAnimationFrame(tick)
    } catch {
      setUsingLiveAudio(false)
      if (ctx && ctx.state !== 'closed') {
        void ctx.close?.().catch?.(() => undefined)
      }
      return
    }

    return () => {
      cancelled = true
      setUsingLiveAudio(false)
      if (rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId)
      }
      try {
        source?.disconnect()
        analyser?.disconnect()
      } catch {
        // Ignore disconnect errors during teardown
      }
      if (ctx && ctx.state !== 'closed') {
        void ctx.close?.().catch?.(() => undefined)
      }
    }
  }, [active, stream, safeCount, reducedMotion])

  const useCssFallback = active && !usingLiveAudio && !reducedMotion

  return (
    <span
      role="presentation"
      aria-hidden="true"
      data-soundwave-state={active ? 'active' : 'idle'}
      className={
        className
          ? `inline-flex h-5 items-center gap-[3px] ${className}`
          : 'inline-flex h-5 items-center gap-[3px]'
      }
    >
      <style>{SOUNDWAVE_CSS}</style>
      {barIndices.map((idx) => {
        const resting = getRestingHeight(idx, safeCount)
        const isAccent = idx % 2 === 1
        const colorClass = isAccent
          ? 'bg-[#d9c39b] dark:bg-[#f0e2c8]'
          : 'bg-[#09090b] dark:bg-[#f0e2c8]'

        return (
          <span
            key={idx}
            ref={(el) => {
              barRefs.current[idx] = el
            }}
            className={`block h-full w-[2.5px] rounded-full origin-center transition-transform duration-100 ${colorClass} ${
              useCssFallback ? 'gg-soundwave-bar-active' : ''
            }`}
            style={{
              transform: usingLiveAudio ? undefined : `scaleY(${resting})`,
              animationDuration: useCssFallback ? `${620 + (idx % 4) * 140}ms` : undefined,
              animationDelay: useCssFallback ? `${idx * 75}ms` : undefined,
            }}
          />
        )
      })}
    </span>
  )
}

export default Soundwave
