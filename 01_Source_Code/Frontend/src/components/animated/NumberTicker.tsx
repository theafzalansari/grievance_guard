import { useEffect, useRef, useState } from 'react'

export interface NumberTickerProps {
  value: number
  prefix?: string
  suffix?: string
  decimals?: number
  className?: string
}

const DURATION_MS = 1000

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

function formatNumber(val: number, decimals: number): string {
  const safeVal = Object.is(val, -0) ? 0 : val
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safeVal)
}

export function NumberTicker({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  className,
}: NumberTickerProps) {
  const shouldSkipAnimation =
    typeof IntersectionObserver === 'undefined' || prefersReducedMotion()

  const ref = useRef<HTMLSpanElement>(null)
  const hasTriggeredRef = useRef<boolean>(shouldSkipAnimation)
  const targetValueRef = useRef<number>(value)
  const rafIdRef = useRef<number | null>(null)

  const [displayValue, setDisplayValue] = useState<number>(() =>
    shouldSkipAnimation ? value : 0,
  )

  useEffect(() => {
    targetValueRef.current = value
    if (hasTriggeredRef.current && rafIdRef.current === null) {
      setDisplayValue(value)
    }
  }, [value])

  useEffect(() => {
    if (hasTriggeredRef.current) return
    if (typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) {
      hasTriggeredRef.current = true
      setDisplayValue(targetValueRef.current)
      return
    }

    const node = ref.current
    if (!node) return

    const startAnimation = () => {
      const target = targetValueRef.current
      if (target === 0 || typeof requestAnimationFrame === 'undefined') {
        setDisplayValue(target)
        return
      }

      const startTime = performance.now()
      const step = (now: number) => {
        const elapsed = now - startTime
        const progress = Math.min(elapsed / DURATION_MS, 1)
        const eased = easeOutCubic(progress)
        const currentTarget = targetValueRef.current

        if (progress < 1) {
          setDisplayValue(currentTarget * eased)
          rafIdRef.current = requestAnimationFrame(step)
        } else {
          rafIdRef.current = null
          setDisplayValue(currentTarget)
        }
      }

      rafIdRef.current = requestAnimationFrame(step)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !hasTriggeredRef.current) {
            hasTriggeredRef.current = true
            observer.disconnect()
            startAnimation()
            break
          }
        }
      },
      { threshold: 0.4 },
    )

    observer.observe(node)

    return () => {
      observer.disconnect()
      if (rafIdRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }
  }, [])

  return (
    <span
      ref={ref}
      className={
        className ? `inline-block tabular-nums ${className}` : 'inline-block tabular-nums'
      }
    >
      {prefix}
      {formatNumber(displayValue, decimals)}
      {suffix}
    </span>
  )
}

export default NumberTicker
