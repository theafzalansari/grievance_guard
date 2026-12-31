import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'

const slides = [
  { image: '/images/banners/banner-1-mission.png', alt: 'Your Voice. A Better City.', to: '/submit-grievance' },
  { image: '/images/banners/banner-2-multilingual.png', alt: 'Speak Your Language. We Listen.', to: '/citizen/voice-companion' },
  { image: '/images/banners/banner-3-routing.png', alt: 'The Right Complaint. The Right Department.', to: '/#how-it-works' },
  { image: '/images/banners/banner-4-resolution.png', alt: 'From Complaint to Resolution.', to: '/track-grievance' },
] as const

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function CitizenBannerCarousel() {
  const [activeIndex, setActiveIndex] = useState(0)
  const [prevIndex, setPrevIndex] = useState<number | null>(null)
  const [direction, setDirection] = useState<1 | -1>(1)
  const [animating, setAnimating] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocusWithin, setIsFocusWithin] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const timeoutRef = useRef<number | null>(null)
  const touchStartX = useRef<number | null>(null)
  const animatingRef = useRef(false)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    let query: MediaQueryList
    try {
      query = window.matchMedia('(prefers-reduced-motion: reduce)')
    } catch {
      return
    }
    const updatePreference = () => {
      setReducedMotion(query.matches)
      if (query.matches) {
        if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
        timeoutRef.current = null
        animatingRef.current = false
        setPrevIndex(null)
        setAnimating(false)
      }
    }
    updatePreference()
    query.addEventListener?.('change', updatePreference)
    return () => query.removeEventListener?.('change', updatePreference)
  }, [])

  useEffect(() => () => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
  }, [])

  const goTo = useCallback((nextIndex: number, dir: 1 | -1) => {
    if (animatingRef.current || nextIndex === activeIndex) return
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)

    if (reducedMotion) {
      animatingRef.current = false
      setPrevIndex(null)
      setActiveIndex(nextIndex)
      setAnimating(false)
      return
    }

    animatingRef.current = true
    setPrevIndex(activeIndex)
    setActiveIndex(nextIndex)
    setDirection(dir)
    setAnimating(true)
    timeoutRef.current = window.setTimeout(() => {
      setPrevIndex(null)
      animatingRef.current = false
      setAnimating(false)
      timeoutRef.current = null
    }, 500)
  }, [activeIndex, reducedMotion])

  useEffect(() => {
    if (isHovered || isFocusWithin || reducedMotion) return
    const timer = window.setInterval(() => {
      goTo((activeIndex + 1) % slides.length, 1)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [activeIndex, goTo, isFocusWithin, isHovered, reducedMotion])

  const showPrevious = () => goTo((activeIndex - 1 + slides.length) % slides.length, -1)
  const showNext = () => goTo((activeIndex + 1) % slides.length, 1)

  const slideStyle = (isPrevious: boolean): CSSProperties => {
    if (reducedMotion || !animating) return {}
    const animationName = isPrevious
      ? direction === 1 ? 'slide-out-to-left' : 'slide-out-to-right'
      : direction === 1 ? 'slide-in-from-right' : 'slide-in-from-left'
    return { animation: `${animationName} 500ms cubic-bezier(0.22, 1, 0.36, 1) forwards` }
  }

  const renderedSlides = prevIndex === null
    ? [{ slide: slides[activeIndex], index: activeIndex, isPrevious: false }]
    : [
        { slide: slides[prevIndex], index: prevIndex, isPrevious: true },
        { slide: slides[activeIndex], index: activeIndex, isPrevious: false },
      ]

  return (
    <section
      role="region"
      aria-label="Citizen services"
      aria-roledescription="carousel"
      className="relative aspect-[21/9] min-h-[160px] w-full overflow-hidden rounded-2xl border border-[#e6e0d4] bg-[#f7f0e4] dark:border-[#262626] dark:bg-[#141414]"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsFocusWithin(false)
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.changedTouches[0]?.clientX ?? null
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current
        const endX = event.changedTouches[0]?.clientX
        touchStartX.current = null
        if (startX == null || endX == null || Math.abs(endX - startX) < 40) return
        if (endX < startX) showNext()
        else showPrevious()
      }}
    >
      <style>{`
        @keyframes slide-in-from-right { from { transform: translateX(100%); } to { transform: translateX(0%); } }
        @keyframes slide-out-to-left { from { transform: translateX(0%); } to { transform: translateX(-100%); } }
        @keyframes slide-in-from-left { from { transform: translateX(-100%); } to { transform: translateX(0%); } }
        @keyframes slide-out-to-right { from { transform: translateX(0%); } to { transform: translateX(100%); } }
        @media (prefers-reduced-motion: reduce) {
          .citizen-banner-slide { animation: none !important; }
        }
      `}</style>

      {renderedSlides.map(({ slide, index, isPrevious }) => (
        <Link
          key={`${slide.image}-${index}`}
          to={slide.to}
          aria-label={slide.alt}
          aria-hidden={isPrevious}
          tabIndex={isPrevious ? -1 : 0}
          data-slide-position={isPrevious ? 'previous' : 'active'}
          className="citizen-banner-slide absolute inset-0 flex h-full w-full cursor-pointer items-center justify-center"
          style={slideStyle(isPrevious)}
        >
          <img src={slide.image} alt={slide.alt} className="h-full w-full object-contain" />
        </Link>
      ))}

      <button
        type="button"
        aria-label="Previous banner"
        onClick={showPrevious}
        className="absolute left-3 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--color-hairline)] bg-[var(--color-navbar-bg)] text-[var(--color-ink)] shadow-sm backdrop-blur-sm transition-colors duration-150 hover:bg-[var(--color-surface)]"
      >
        <ChevronLeft size={19} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Next banner"
        onClick={showNext}
        className="absolute right-3 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--color-hairline)] bg-[var(--color-navbar-bg)] text-[var(--color-ink)] shadow-sm backdrop-blur-sm transition-colors duration-150 hover:bg-[var(--color-surface)]"
      >
        <ChevronRight size={19} aria-hidden="true" />
      </button>

      <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[var(--color-navbar-bg)] px-2 py-1 shadow-sm backdrop-blur-sm">
        {slides.map((slide, index) => (
          <button
            key={slide.image}
            type="button"
            aria-label={`Go to banner ${index + 1}`}
            aria-pressed={index === activeIndex}
            onClick={() => goTo(index, index > activeIndex ? 1 : -1)}
            className="grid size-6 place-items-center rounded-full after:h-2 after:w-2 after:rounded-full after:bg-[var(--color-muted)] after:transition-all after:duration-150 aria-pressed:after:w-6 aria-pressed:after:bg-[var(--color-primary)]"
          />
        ))}
      </div>
    </section>
  )
}
