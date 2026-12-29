import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  MapPin,
  Mic,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../contexts/LanguageContext'

const SLIDE_COUNT = 4
const AUTOPLAY_MS = 4500

function ShowcaseImageFrame({
  src,
  alt,
  width,
  height,
}: {
  src: string
  alt: string
  width?: number
  height?: number
}) {
  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-xl"
      style={{
        backgroundColor: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        className="h-full w-full object-cover saturate-50 sepia-25 transition-transform duration-500"
      />
    </div>
  )
}

function StreetReportIllustration() {
  return (
    <ShowcaseImageFrame
      src="/images/showcase-report.webp"
      alt="Citizen documenting a civic infrastructure issue on smartphone"
      width={600}
      height={338}
    />
  )
}

function VoiceCompanionIllustration() {
  return (
    <ShowcaseImageFrame
      src="/images/showcase-voice.jpg"
      alt="Multilingual voice companion smartphone with emerald and orange acoustic waves"
    />
  )
}

function RoutingIllustration() {
  return (
    <ShowcaseImageFrame
      src="/images/showcase-routing.jpg"
      alt="3D civic command hub routing cases to municipal department nodes"
    />
  )
}

function ResolutionIllustration() {
  return (
    <ShowcaseImageFrame
      src="/images/showcase-resolution.jpg"
      alt="Clean repaired city street with emerald civic verification light"
    />
  )
}

export function HeroShowcaseCarousel() {
  const { t } = useLanguage()
  const [activeIndex, setActiveIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const touchStartXRef = useRef<number | null>(null)

  const slides = [
    {
      id: 'report',
      badge: t('showcase.slide1Badge'),
      title: t('showcase.slide1Title'),
      description: t('showcase.slide1Desc'),
      meta: t('showcase.slide1Meta'),
      icon: MapPin,
      visual: <StreetReportIllustration />,
    },
    {
      id: 'voice',
      badge: t('showcase.slide2Badge'),
      title: t('showcase.slide2Title'),
      description: t('showcase.slide2Desc'),
      meta: t('showcase.slide2Meta'),
      icon: Mic,
      visual: <VoiceCompanionIllustration />,
    },
    {
      id: 'routing',
      badge: t('showcase.slide3Badge'),
      title: t('showcase.slide3Title'),
      description: t('showcase.slide3Desc'),
      meta: t('showcase.slide3Meta'),
      icon: GitBranch,
      visual: <RoutingIllustration />,
    },
    {
      id: 'resolution',
      badge: t('showcase.slide4Badge'),
      title: t('showcase.slide4Title'),
      description: t('showcase.slide4Desc'),
      meta: t('showcase.slide4Meta'),
      icon: CheckCircle2,
      visual: <ResolutionIllustration />,
    },
  ]

  useEffect(() => {
    if (paused || typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDE_COUNT)
    }, AUTOPLAY_MS)
    return () => window.clearInterval(timer)
  }, [paused])

  const activeSlide = slides[activeIndex]
  const Icon = activeSlide.icon

  return (
    <section
      aria-label={t('showcase.ariaLabel')}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        const startX = touchStartXRef.current
        const endX = e.changedTouches[0]?.clientX ?? null
        if (startX !== null && endX !== null) {
          const delta = endX - startX
          if (delta < -45) setActiveIndex((prev) => (prev + 1) % SLIDE_COUNT)
          else if (delta > 45) setActiveIndex((prev) => (prev - 1 + SLIDE_COUNT) % SLIDE_COUNT)
        }
        touchStartXRef.current = null
      }}
      className="mt-6 rounded-2xl p-2 sm:p-4"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline)',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center p-3 sm:p-6 rounded-xl" style={{ backgroundColor: 'var(--color-surface)' }}>
        {/* Left: Visual Illustration (Consistent 16:10 frame) */}
        <div className="lg:col-span-6 aspect-[16/10] w-full overflow-hidden rounded-xl border" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}>
          {activeSlide.visual}
        </div>

        {/* Right: Narrative & Controls */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-4 min-h-[285px]">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-semibold mb-3" style={{ backgroundColor: 'var(--color-primary-soft)', color: 'var(--color-primary)', border: '1px solid var(--color-primary-border)' }}>
              <Icon size={14} strokeWidth={2} aria-hidden="true" />
              <span>{activeSlide.badge}</span>
            </div>

            <h2 className="text-[22px] sm:text-[26px] font-semibold leading-[1.2] tracking-[-0.02em] m-0" style={{ color: 'var(--color-ink)' }}>
              {activeSlide.title}
            </h2>

            <p className="mt-2.5 text-[14.5px] sm:text-[15.5px] leading-[1.6] m-0" style={{ color: 'var(--color-body)' }}>
              {activeSlide.description}
            </p>

            <div className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-mono font-medium" style={{ color: 'var(--color-link)' }}>
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{activeSlide.meta}</span>
            </div>
          </div>

          {/* Progress Dots & Manual Prev/Next */}
          <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
            <div className="flex items-center sm:gap-2" role="tablist" aria-label="Showcase slides">
              {slides.map((s, idx) => {
                const isActive = idx === activeIndex
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={s.title}
                    onClick={() => setActiveIndex(idx)}
                    className="min-w-[24px] min-h-[24px] p-1 sm:p-2 bg-transparent flex items-center justify-center rounded-full cursor-pointer border-0"
                  >
                    <span
                      className="block h-2.5 rounded-full transition-all duration-200"
                      style={{
                        width: isActive ? '28px' : '10px',
                        backgroundColor: isActive ? 'var(--color-link)' : 'var(--color-hairline)',
                      }}
                    />
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous slide"
                onClick={() => setActiveIndex((prev) => (prev - 1 + SLIDE_COUNT) % SLIDE_COUNT)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-[var(--color-surface-soft)]"
                style={{
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-ink)',
                }}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next slide"
                onClick={() => setActiveIndex((prev) => (prev + 1) % SLIDE_COUNT)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-[var(--color-surface-soft)]"
                style={{
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-ink)',
                }}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
