import { useEffect, useState } from 'react'

/**
 * Fixed top reading-progress bar tracking actual document scroll percentage (0% -> 100%).
 * Uses GPU transform: scaleX(...) with zero layout shifts.
 */
export function ScrollProgressBar() {
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const updateProgress = () => {
      const doc = document.documentElement
      const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight)
      const ratio = Math.min(1, Math.max(0, window.scrollY / scrollable))
      setProgress(ratio)
    }

    updateProgress()
    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress, { passive: true })
    return () => {
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      data-testid="scroll-progress-bar"
      className="fixed top-0 left-0 right-0 z-[60] h-[3px] pointer-events-none"
      style={{ backgroundColor: 'var(--color-hairline)' }}
    >
      <div
        className="h-full w-full origin-left transition-transform duration-75 ease-out"
        style={{
          transform: `scaleX(${progress})`,
          background: 'var(--color-primary)',
        }}
      />
    </div>
  )
}
