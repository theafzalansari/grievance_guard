import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Mic,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { DashedLine } from './DashedLine'

function IntakePreviewVisual() {
  return (
    <div
      className="flex h-full flex-col justify-between rounded-xl p-4"
      style={{
        backgroundColor: 'var(--color-surface-soft)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            color: 'var(--color-body)',
          }}
        >
          <Mic size={12} strokeWidth={2} style={{ color: 'var(--color-ink)' }} aria-hidden="true" />
          मराठी · हिंदी · EN
        </span>
        <span
          className="text-[11px] font-mono"
          style={{ color: 'var(--color-muted)' }}
        >
          3/3 max
        </span>
      </div>

      {/* Minimal Photo Slots */}
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((slot) => (
          <div
            key={slot}
            className="flex aspect-[4/3] flex-col items-center justify-center rounded-lg"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: slot <= 2
                ? '1px solid var(--color-hairline-strong)'
                : '1px dashed var(--color-hairline-strong)',
            }}
          >
            <Camera
              size={15}
              strokeWidth={1.6}
              aria-hidden="true"
              style={{
                color: slot <= 2 ? 'var(--color-ink)' : 'var(--color-faint)',
              }}
            />
            <span
              className="mt-1 text-[10px] font-medium"
              style={{
                color: slot <= 2 ? 'var(--color-body)' : 'var(--color-faint)',
              }}
            >
              #{slot}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <span
          className="h-1.5 flex-1 rounded-full overflow-hidden"
          style={{ backgroundColor: 'var(--color-hairline)' }}
        >
          <span
            className="block h-full w-4/5 rounded-full"
            style={{ backgroundColor: 'var(--color-primary)' }}
          />
        </span>
        <span className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
          Mobile ready
        </span>
      </div>
    </div>
  )
}

function TriagePreviewVisual() {
  const rows = [
    { label: 'Category', value: 'Water Leakage', pct: '94%' },
    { label: 'Priority', value: 'High (Utility)', pct: '82%' },
    { label: 'Precedents', value: '3 matched', pct: '76%' },
  ]

  return (
    <div
      className="flex h-full flex-col justify-between rounded-xl p-4"
      style={{
        backgroundColor: 'var(--color-surface-soft)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      <div className="flex items-center justify-between">
        <span
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--color-primary-soft)',
            border: '1px solid var(--color-primary-border)',
            color: 'var(--color-ink)',
          }}
        >
          <Sparkles size={12} strokeWidth={2} aria-hidden="true" />
          Explainable Card
        </span>
        <ShieldCheck
          size={15}
          strokeWidth={1.8}
          aria-hidden="true"
          style={{ color: 'var(--color-muted)' }}
        />
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-lg px-3 py-1.5"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
            }}
          >
            <div className="flex items-center justify-between text-[12px]">
              <span style={{ color: 'var(--color-muted)' }}>{row.label}</span>
              <span className="font-semibold" style={{ color: 'var(--color-ink)' }}>
                {row.value}
              </span>
            </div>
            <div
              className="mt-1 h-1 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--color-surface)' }}
            >
              <div
                className="h-full rounded-full"
                style={{ width: row.pct, backgroundColor: 'var(--color-primary)' }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ResolutionPreviewVisual() {
  return (
    <div
      className="flex h-full flex-col items-stretch justify-center gap-4 rounded-xl p-4"
      style={{
        backgroundColor: 'var(--color-surface-soft)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      <div
        className="rounded-lg p-3.5"
        style={{
          backgroundColor: 'var(--color-canvas)',
          border: '1px solid var(--color-hairline)',
        }}
      >
        <div className="flex items-center gap-2">
          <CheckCircle2
            size={15}
            strokeWidth={2}
            aria-hidden="true"
            style={{ color: 'var(--civic-trust)' }}
          />
          <span className="text-[12px] font-semibold" style={{ color: 'var(--color-ink)' }}>
            Officer update posted
          </span>
        </div>
        <p className="m-0 mt-1.5 text-[12px] leading-[1.45]" style={{ color: 'var(--color-muted)' }}>
          Pipeline valve replaced near Ward 14 stop. Awaiting citizen confirmation.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold"
          style={{
            backgroundColor: 'var(--color-champagne)',
            border: '1px solid var(--color-champagne-border)',
            color: 'var(--color-champagne-ink)',
          }}
        >
          <CheckCircle2 size={13} strokeWidth={2.2} aria-hidden="true" />
          Confirm Fix
        </div>
        <div
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline-strong)',
            color: 'var(--color-ink)',
          }}
        >
          <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
          Reopen Case
        </div>
      </div>
    </div>
  )
}

export function FeaturesSection() {
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const { t } = useLanguage()
  const sectionRef = useRef<HTMLElement | null>(null)
  const intakeLink =
    user?.role === 'citizen'
      ? '/citizen/submit'
      : user
        ? getDefaultRouteForRole(user.role)
        : '/citizen/login?next=/citizen/submit'

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !sectionRef.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.registerPlugin(ScrollTrigger)
    const ctx = gsap.context(() => {
      gsap.from('.gg-bento-card', {
        y: 18,
        opacity: 0,
        duration: 0.5,
        stagger: 0.1,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: sectionRef.current,
          start: 'top 82%',
          once: true,
        },
      })
    }, sectionRef)
    return () => ctx.revert()
  }, [])

  const cards = [
    {
      eyebrow: t('landing.feature1Title'),
      title: t('landing.ml.bento1Title'),
      description: t('landing.ml.bento1Desc'),
      to: intakeLink,
      visual: <IntakePreviewVisual />,
    },
    {
      eyebrow: t('landing.feature7Title'),
      title: t('landing.ml.bento2Title'),
      description: t('landing.ml.bento2Desc'),
      to: '/#how-it-works',
      visual: <TriagePreviewVisual />,
    },
    {
      eyebrow: t('landing.feature4Title'),
      title: t('landing.ml.bento3Title'),
      description: t('landing.ml.bento3Desc'),
      to: '/track-grievance',
      visual: <ResolutionPreviewVisual />,
    },
  ]

  return (
    <section
      ref={sectionRef}
      id="features"
      aria-labelledby="features-heading"
      className="py-16 sm:py-20 lg:py-24"
      style={{ scrollMarginTop: '68px' }}
    >
      <div className="landing-container">
        {/* Mainline-style dashed divider with centered mono eyebrow */}
        <div className="relative flex items-center justify-center">
          <DashedLine orientation="horizontal" fade />
          <span
            className="absolute px-3 font-mono text-[11px] font-medium tracking-[0.08em] uppercase hidden sm:inline-block"
            style={{
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-muted)',
            }}
          >
            {t('landing.ml.featuresDivider')}
          </span>
        </div>

        {/* 2-Column Editorial Section Header */}
        <div className="mx-auto mt-10 grid max-w-[960px] items-end gap-4 md:mt-14 lg:grid-cols-2 lg:gap-12">
          <h2
            id="features-heading"
            className="text-[28px] leading-[1.14] font-semibold tracking-[-0.025em] sm:text-[36px] lg:text-[40px]"
            style={{ color: 'var(--color-ink)' }}
          >
            {t('landing.featuresHeading')}
          </h2>
          <p
            className="m-0 text-[15px] leading-[1.6] sm:text-[16px]"
            style={{ color: 'var(--color-muted)' }}
          >
            {t('landing.ml.featuresSummary')}
          </p>
        </div>

        {/* Mainline 3-Column Bordered Bento Card */}
        <div
          className="mt-10 md:mt-12 rounded-2xl overflow-hidden"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
          }}
        >
          <div className="flex flex-col md:flex-row">
            {cards.map((card, i) => {
              const isHash = card.to.startsWith('/#')
              const linkClass =
                'group mt-6 flex flex-1 items-start justify-between gap-4 no-underline hover:no-underline'

              const inner = (
                <>
                  <div className="min-w-0 flex flex-col">
                    <span
                      className="block text-[11px] font-mono uppercase tracking-[0.05em] mb-1.5"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {card.eyebrow}
                    </span>
                    <h3
                      className="text-[19px] leading-[1.25] font-semibold tracking-[-0.02em] sm:text-[21px]"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {card.title}
                    </h3>
                    <p
                      className="m-0 mt-2 text-[14px] leading-[1.55]"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {card.description}
                    </p>
                  </div>

                  <span
                    className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors group-hover:bg-[var(--color-surface)]"
                    style={{
                      border: '1px solid var(--color-hairline)',
                      color: 'var(--color-ink)',
                    }}
                    aria-hidden="true"
                  >
                    <ChevronRight
                      size={17}
                      strokeWidth={1.75}
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  </span>
                </>
              )

              return (
                <div key={card.title} className="gg-bento-card flex flex-1 flex-col md:flex-row min-w-0">
                  <div className="flex flex-1 flex-col p-5 sm:p-6 min-w-0">
                    {/* Identical fixed height across all 3 columns on desktop */}
                    <div className="h-[220px] md:h-[220px] w-full shrink-0">
                      {card.visual}
                    </div>

                    {isHash ? (
                      <a href={card.to.slice(1)} className={linkClass}>
                        {inner}
                      </a>
                    ) : (
                      <Link to={card.to} className={linkClass}>
                        {inner}
                      </Link>
                    )}
                  </div>

                  {i < cards.length - 1 && (
                    <>
                      <div className="hidden md:block py-4">
                        <DashedLine orientation="vertical" fade={false} />
                      </div>
                      <div className="md:hidden px-4">
                        <DashedLine orientation="horizontal" fade={false} />
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
