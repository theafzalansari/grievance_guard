import gsap from 'gsap'
import { useEffect, useState } from 'react'

export interface TypewriterHeadlineProps {
  text: string
  className?: string
  style?: React.CSSProperties
}

/**
 * GSAP-driven looping typewriter headline with zero layout shift,
 * screen-reader static text, and prefers-reduced-motion fallback.
 */
export function TypewriterHeadline({ text, className = '', style }: TypewriterHeadlineProps) {
  const [displayedCount, setDisplayedCount] = useState<number>(() => text.length)
  const [reducedMotion, setReducedMotion] = useState<boolean>(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const isReduced = Boolean(mq?.matches)
    setReducedMotion(isReduced)
    if (isReduced) {
      setDisplayedCount(text.length)
      return
    }

    const proxy = { count: 0 }
    setDisplayedCount(0)

    const tl = gsap.timeline({ repeat: -1 })
    const typeDuration = Math.max(1.4, text.length * 0.048)
    const eraseDuration = Math.max(0.8, text.length * 0.025)

    tl.to(proxy, {
      count: text.length,
      duration: typeDuration,
      ease: 'none',
      onUpdate: () => setDisplayedCount(Math.round(proxy.count)),
    })
      .to({}, { duration: 2.2 })
      .to(proxy, {
        count: 0,
        duration: eraseDuration,
        ease: 'none',
        onUpdate: () => setDisplayedCount(Math.round(proxy.count)),
      })
      .to({}, { duration: 0.55 })

    return () => {
      tl.kill()
    }
  }, [text])

  const visibleText = reducedMotion ? text : text.slice(0, displayedCount)

  return (
    <h1 className={`relative grid ${className}`} style={style}>
      {/* Accessible static text for screen readers & SEO */}
      <span className="sr-only">{text}</span>

      {/* Invisible static sizer to prevent layout shift during typing/erasing */}
      <span aria-hidden="true" className="col-start-1 row-start-1 opacity-0 pointer-events-none select-none">
        {text}
      </span>

      {/* Visible animated layer */}
      <span aria-hidden="true" className="col-start-1 row-start-1">
        {visibleText}
        {!reducedMotion && (
          <span
            className="inline-block w-[2px] h-[0.9em] ml-1 align-middle animate-pulse"
            style={{ backgroundColor: 'var(--color-ink)' }}
          />
        )}
      </span>
    </h1>
  )
}
