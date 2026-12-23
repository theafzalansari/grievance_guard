import { useEffect, useId, useState, type RefObject } from 'react'

export interface AnimatedBeamProps {
  containerRef: RefObject<HTMLElement | null>
  fromRef: RefObject<HTMLElement | null>
  toRef: RefObject<HTMLElement | null>
  curvature?: number
  reverse?: boolean
  duration?: number
  delay?: number
  pathWidth?: number
  startXOffset?: number
  startYOffset?: number
  endXOffset?: number
  endYOffset?: number
  className?: string
}

const BEAM_CSS = `
@keyframes gg-beam-travel {
  0% { stroke-dashoffset: 100; }
  100% { stroke-dashoffset: -32; }
}
@keyframes gg-beam-travel-reverse {
  0% { stroke-dashoffset: -32; }
  100% { stroke-dashoffset: 100; }
}
.gg-beam-pulse {
  animation-name: gg-beam-travel;
  animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
  animation-iteration-count: infinite;
}
.gg-beam-pulse-reverse {
  animation-name: gg-beam-travel-reverse;
  animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
  animation-iteration-count: infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gg-beam-pulse,
  .gg-beam-pulse-reverse {
    animation: none !important;
    opacity: 0 !important;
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

export function AnimatedBeam({
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  reverse = false,
  duration = 3.2,
  delay = 0,
  pathWidth = 2,
  startXOffset = 0,
  startYOffset = 0,
  endXOffset = 0,
  endYOffset = 0,
  className,
}: AnimatedBeamProps) {
  const rawId = useId()
  const gradientId = `gg-beam-grad-${rawId.replace(/:/g, '')}`
  const reducedMotion = prefersReducedMotion()

  const [pathD, setPathD] = useState('')
  const [svgDimensions, setSvgDimensions] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const updatePath = () => {
      const container = containerRef.current
      const fromEl = fromRef.current
      const toEl = toRef.current
      if (!container || !fromEl || !toEl) return

      const containerRect = container.getBoundingClientRect()
      const fromRect = fromEl.getBoundingClientRect()
      const toRect = toEl.getBoundingClientRect()

      const width = containerRect.width
      const height = containerRect.height
      setSvgDimensions({ width, height })

      const startX = fromRect.left - containerRect.left + fromRect.width / 2 + startXOffset
      const startY = fromRect.top - containerRect.top + fromRect.height / 2 + startYOffset
      const endX = toRect.left - containerRect.left + toRect.width / 2 + endXOffset
      const endY = toRect.top - containerRect.top + toRect.height / 2 + endYOffset

      const controlX = (startX + endX) / 2
      const controlY = (startY + endY) / 2 - curvature

      setPathD(`M ${startX},${startY} Q ${controlX},${controlY} ${endX},${endY}`)
    }

    updatePath()

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updatePath()
      })
      if (containerRef.current) resizeObserver.observe(containerRef.current)
      if (fromRef.current) resizeObserver.observe(fromRef.current)
      if (toRef.current) resizeObserver.observe(toRef.current)
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', updatePath)
    }

    return () => {
      resizeObserver?.disconnect()
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', updatePath)
      }
    }
  }, [
    containerRef,
    fromRef,
    toRef,
    curvature,
    startXOffset,
    startYOffset,
    endXOffset,
    endYOffset,
  ])

  return (
    <svg
      fill="none"
      width={svgDimensions.width}
      height={svgDimensions.height}
      viewBox={`0 0 ${Math.max(svgDimensions.width, 1)} ${Math.max(svgDimensions.height, 1)}`}
      aria-hidden="true"
      data-animated-beam="true"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className={
        className
          ? `pointer-events-none absolute left-0 top-0 transform-gpu text-[#e6e0d4] dark:text-[#262626] ${className}`
          : 'pointer-events-none absolute left-0 top-0 transform-gpu text-[#e6e0d4] dark:text-[#262626]'
      }
    >
      <style>{BEAM_CSS}</style>
      <defs>
        <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f0e2c8" stopOpacity="0" />
          <stop offset="28%" stopColor="#d9c39b" stopOpacity="1" />
          <stop offset="65%" stopColor="#f0e2c8" stopOpacity="1" />
          <stop offset="100%" stopColor="#d9c39b" stopOpacity="0" />
        </linearGradient>
      </defs>

      {pathD && (
        <path
          d={pathD}
          stroke="currentColor"
          strokeWidth={pathWidth}
          strokeLinecap="round"
        />
      )}

      {pathD && !reducedMotion && (
        <path
          d={pathD}
          pathLength={100}
          stroke={`url(#${gradientId})`}
          strokeWidth={pathWidth + 0.5}
          strokeLinecap="round"
          strokeDasharray="28 104"
          className={reverse ? 'gg-beam-pulse-reverse' : 'gg-beam-pulse'}
          style={{
            animationDuration: `${duration}s`,
            animationDelay: `${delay}s`,
          }}
        />
      )}
    </svg>
  )
}

export default AnimatedBeam
