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
      style={{ backgroundColor: 'rgba(8, 13, 10, 0.12)' }}
    >
      <div
        className="h-full w-full origin-left transition-transform duration-75 ease-out"
        style={{
          transform: `scaleX(${progress})`,
          background: 'linear-gradient(90deg, #35A85B 0%, #4AAE5E 55%, #F28C28 100%)',
        }}
      />
    </div>
  )
}
