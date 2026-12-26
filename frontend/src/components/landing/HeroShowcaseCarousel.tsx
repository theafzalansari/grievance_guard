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

function StreetReportIllustration() {
  return (
    <svg viewBox="0 0 360 220" className="w-full h-full" role="img" aria-label="Civic street scene illustration">
      <rect width="360" height="220" rx="14" fill="#0F1411" />
      <rect y="156" width="360" height="64" fill="#18221C" />
      <path d="M0 170 H360" stroke="#4AAE5E" strokeWidth="2" strokeDasharray="8 6" opacity="0.45" />
      <rect x="24" y="64" width="68" height="92" rx="6" fill="#141916" stroke="#26332B" strokeWidth="1.5" />
      <rect x="36" y="80" width="16" height="16" rx="3" fill="#1F2E24" />
      <rect x="62" y="80" width="16" height="16" rx="3" fill="#1F2E24" />
      <rect x="36" y="108" width="16" height="16" rx="3" fill="#1F2E24" />
      <rect x="62" y="108" width="16" height="16" rx="3" fill="#4AAE5E" opacity="0.5" />
      <rect x="108" y="42" width="84" height="114" rx="6" fill="#161D19" stroke="#26332B" strokeWidth="1.5" />
      <rect x="124" y="60" width="20" height="20" rx="3" fill="#223328" />
      <rect x="156" y="60" width="20" height="20" rx="3" fill="#223328" />
      <rect x="124" y="92" width="20" height="20" rx="3" fill="#4AAE5E" opacity="0.45" />
      <rect x="156" y="92" width="20" height="20" rx="3" fill="#223328" />
      <ellipse cx="255" cy="172" rx="44" ry="12" fill="#E88732" opacity="0.24" />
      <path d="M236 168 L255 150 L274 168 Z" fill="#E88732" />
      <circle cx="255" cy="126" r="20" fill="#4AAE5E" />
      <circle cx="255" cy="126" r="7" fill="#0A0A0A" />
      <path d="M316 156 V66 H294" fill="none" stroke="#4AAE5E" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
      <circle cx="294" cy="70" r="6" fill="#4AAE5E" />
    </svg>
  )
}

function VoiceCompanionIllustration() {
  return (
    <svg viewBox="0 0 360 220" className="w-full h-full" role="img" aria-label="Multilingual voice companion illustration">
      <rect width="360" height="220" rx="14" fill="#0F1411" />
      <circle cx="180" cy="96" r="56" fill="#17241C" />
      <circle cx="180" cy="96" r="38" fill="#3C944C" />
      <rect x="171" y="76" width="18" height="28" rx="9" fill="#FFFFFF" />
      <path d="M164 96 C164 106 196 106 196 96 M180 105 V116 M170 116 H190" stroke="#0A0A0A" strokeWidth="3" strokeLinecap="round" fill="none" />
      {[56, 72, 88, 104, 244, 260, 276, 292].map((x, idx) => {
        const h = [18, 32, 44, 26, 24, 42, 30, 16][idx]
        return (
          <rect
            key={x}
            x={x}
            y={96 - h / 2}
            width="6"
            height={h}
            rx="3"
            fill={idx % 2 === 0 ? '#4AAE5E' : '#E88732'}
            opacity="0.88"
          />
        )
      })}
      <rect x="44" y="168" width="80" height="28" rx="14" fill="#161D19" stroke="#2D3D33" />
      <text x="84" y="186" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="600">मराठी</text>
      <rect x="140" y="168" width="80" height="28" rx="14" fill="#161D19" stroke="#2D3D33" />
      <text x="180" y="186" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="600">हिन्दी</text>
      <rect x="236" y="168" width="80" height="28" rx="14" fill="#4AAE5E" />
      <text x="276" y="186" textAnchor="middle" fill="#0A0A0A" fontSize="12" fontWeight="700">English</text>
    </svg>
  )
}

function RoutingIllustration() {
  return (
    <svg viewBox="0 0 360 220" className="w-full h-full" role="img" aria-label="Intelligent department routing illustration">
      <rect width="360" height="220" rx="14" fill="#0F1411" />
      <path d="M90 110 H155 M205 110 L256 64 M205 110 H256 M205 110 L256 156" stroke="#4AAE5E" strokeWidth="2.5" strokeDasharray="5 4" opacity="0.7" />
      <rect x="26" y="84" width="66" height="52" rx="10" fill="#161D19" stroke="#2D3D33" strokeWidth="1.5" />
      <circle cx="59" cy="103" r="8" fill="#4AAE5E" />
      <rect x="40" y="118" width="38" height="6" rx="3" fill="#A3A3A3" opacity="0.4" />
      <circle cx="180" cy="110" r="30" fill="#3C944C" />
      <circle cx="180" cy="110" r="14" fill="#0A0A0A" />
      {[42, 88, 134].map((y, idx) => (
        <g key={y}>
          <rect x="256" y={y} width="78" height="42" rx="10" fill="#161D19" stroke={idx === 1 ? '#4AAE5E' : '#2D3D33'} strokeWidth={idx === 1 ? '2' : '1.5'} />
          <circle cx="274" cy={y + 21} r="6" fill={idx === 1 ? '#4AAE5E' : '#E88732'} />
          <rect x="288" y={y + 18} width="34" height="6" rx="3" fill="#FFFFFF" opacity="0.45" />
        </g>
      ))}
    </svg>
  )
}

function ResolutionIllustration() {
  return (
    <svg viewBox="0 0 360 220" className="w-full h-full" role="img" aria-label="Before and after resolution confirmation illustration">
      <rect width="360" height="220" rx="14" fill="#0F1411" />
      <rect x="26" y="34" width="136" height="106" rx="12" fill="#161D19" stroke="#2D3D33" strokeWidth="1.5" />
      <rect x="42" y="50" width="54" height="18" rx="9" fill="#E88732" opacity="0.22" />
      <text x="69" y="63" textAnchor="middle" fill="#FCD34D" fontSize="10" fontWeight="700">BEFORE</text>
      <path d="M52 108 Q94 82 136 112" stroke="#E88732" strokeWidth="4" fill="none" strokeLinecap="round" />
      <rect x="198" y="34" width="136" height="106" rx="12" fill="#161D19" stroke="#4AAE5E" strokeWidth="2" />
      <rect x="214" y="50" width="54" height="18" rx="9" fill="#4AAE5E" opacity="0.22" />
      <text x="241" y="63" textAnchor="middle" fill="#6EE7B7" fontSize="10" fontWeight="700">AFTER</text>
      <path d="M222 104 H310" stroke="#4AAE5E" strokeWidth="4" strokeLinecap="round" />
      <circle cx="304" cy="60" r="10" fill="#4AAE5E" />
      <path d="M299 60 L303 64 L310 56" stroke="#0A0A0A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <line x1="56" y1="178" x2="304" y2="178" stroke="#4AAE5E" strokeWidth="2.5" opacity="0.35" />
      <circle cx="56" cy="178" r="7" fill="#3C944C" />
      <circle cx="180" cy="178" r="7" fill="#E88732" />
      <circle cx="304" cy="178" r="8" fill="#4AAE5E" />
    </svg>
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
      className="mt-12 rounded-2xl p-3 sm:p-4"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline-strong)',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center p-3 sm:p-6 rounded-xl" style={{ backgroundColor: 'var(--color-canvas)' }}>
        {/* Left: Visual Illustration (Consistent 16:10 frame) */}
        <div className="lg:col-span-6 aspect-[16/10] w-full overflow-hidden rounded-xl border" style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)' }}>
          {activeSlide.visual}
        </div>

        {/* Right: Narrative & Controls */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-4 min-h-[210px]">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-semibold mb-3" style={{ backgroundColor: 'var(--status-green-bg)', color: 'var(--status-green-text)', border: '1px solid var(--status-green-border)' }}>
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
            <div className="flex items-center gap-2" role="tablist" aria-label="Showcase slides">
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
                    className="h-2.5 rounded-full transition-all duration-200 cursor-pointer border-0"
                    style={{
                      width: isActive ? '28px' : '10px',
                      backgroundColor: isActive ? 'var(--color-link)' : 'var(--color-hairline-strong)',
                    }}
                  />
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
