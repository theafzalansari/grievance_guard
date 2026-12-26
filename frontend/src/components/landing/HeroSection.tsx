import {
  ArrowRight,
  Building2,
  Camera,
  Check,
  Clock,
  Eye,
  Languages,
  Mic,
  Scale,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import gsap from 'gsap'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { PriorityBadge } from '../PriorityBadge'
import { DashedLine } from './DashedLine'
import { TypewriterHeadline } from './TypewriterHeadline'

const CivicNetworkCanvas = lazy(() => import('./CivicNetworkCanvas'))

const TRUST_HIGHLIGHTS = [
  {
    icon: Languages,
    titleKey: 'landing.trust1Label',
    descKey: 'landing.trust1Detail',
  },
  {
    icon: UserCheck,
    titleKey: 'landing.trust2Label',
    descKey: 'landing.trust2Detail',
  },
  {
    icon: Eye,
    titleKey: 'landing.trust3Label',
    descKey: 'landing.trust3Detail',
  },
  {
    icon: Scale,
    titleKey: 'landing.trust4Label',
    descKey: 'landing.trust4Detail',
  },
] as const

const PREVIEW_STAGES = [
  { key: 'landing.ml.previewStage1', done: true, active: false },
  { key: 'landing.ml.previewStage2', done: true, active: false },
  { key: 'landing.ml.previewStage3', done: true, active: false },
  { key: 'landing.ml.previewStage4', done: false, active: true },
  { key: 'landing.ml.previewStage5', done: false, active: false },
] as const

export function HeroSection() {
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const { t } = useLanguage()
  const heroRef = useRef<HTMLElement | null>(null)
  const isCitizen = user?.role === 'citizen'
  const isStaff = Boolean(user && user.role !== 'citizen')
  const staffHome = user ? getDefaultRouteForRole(user.role) : '/app/overview'

  useEffect(() => {
    if (typeof window === 'undefined' || !heroRef.current) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.from('.gg-hero-stagger', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      })
    }, heroRef)
    return () => ctx.revert()
  }, [])

  return (
    <section
      ref={heroRef}
      id="overview"
      className="relative overflow-hidden landing-hero-gradient pt-24 pb-10 sm:pt-28 sm:pb-12 lg:pt-28 lg:pb-16"
      style={{ scrollMarginTop: '72px' }}
    >
      <Suspense fallback={null}>
        <CivicNetworkCanvas />
      </Suspense>
      {/* 3D-tilted double-line engraved champagne shield watermark behind hero headline */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 240 280"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none select-none absolute -top-6 -left-20 z-0 w-[420px] h-auto md:-top-14 md:-left-28 md:w-[580px] lg:-left-24 lg:w-[640px]"
        style={{
          transform: 'perspective(900px) rotateY(20deg) rotateX(8deg) rotateZ(-8deg)',
          transformOrigin: 'center center',
        }}
      >
        <defs>
          <linearGradient id="hero-shield-stroke-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#bfa065" stopOpacity="0.80" />
            <stop offset="55%" stopColor="#d6be8c" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#d6be8c" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-shield-fill-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#bfa065" stopOpacity="0.1" />
            <stop offset="65%" stopColor="#d6be8c" stopOpacity="0" />
            <stop offset="100%" stopColor="#d6be8c" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-shield-stroke-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f0e2c8" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#c9ad76" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#c9ad76" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-shield-fill-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f0e2c8" stopOpacity="0.1" />
            <stop offset="65%" stopColor="#c9ad76" stopOpacity="0" />
            <stop offset="100%" stopColor="#c9ad76" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g className="block dark:hidden">
          <path
            d="M120 12 L26 50 V126 C26 190 66 241 120 258 C174 241 214 190 214 126 V50 L120 12 Z"
            fill="url(#hero-shield-fill-light)"
          />
          <path
            d="M120 12 L26 50 V126 C26 190 66 241 120 258 C174 241 214 190 214 126 V50 L120 12 Z"
            fill="none"
            stroke="url(#hero-shield-stroke-light)"
            strokeWidth="6"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d="M120 28 L40 60 V125 C40 180 74 225 120 240 C166 225 200 180 200 125 V60 L120 28 Z"
            fill="none"
            stroke="url(#hero-shield-stroke-light)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>

        <g className="hidden dark:block">
          <path
            d="M120 12 L26 50 V126 C26 190 66 241 120 258 C174 241 214 190 214 126 V50 L120 12 Z"
            fill="url(#hero-shield-fill-dark)"
          />
          <path
            d="M120 12 L26 50 V126 C26 190 66 241 120 258 C174 241 214 190 214 126 V50 L120 12 Z"
            fill="none"
            stroke="url(#hero-shield-stroke-dark)"
            strokeWidth="6"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d="M120 28 L40 60 V125 C40 180 74 225 120 240 C166 225 200 180 200 125 V60 L120 28 Z"
            fill="none"
            stroke="url(#hero-shield-stroke-dark)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      </svg>

      <div className="landing-container relative z-10">
        {/* Mainline-style 2-column split */}
        <div className="flex flex-col justify-between gap-7 lg:flex-row lg:items-center lg:gap-14">
          {/* Left column: headline, subtitle, 2 crisp CTAs */}
          <div className="flex-1 min-w-0">
            <div
              className="inline-flex items-center gap-2 rounded-lg px-3 py-1 text-[12px] font-medium mb-3.5"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-body)',
              }}
            >
              <ShieldCheck
                size={14}
                strokeWidth={2}
                aria-hidden="true"
                style={{ color: 'var(--color-ink)' }}
              />
              <span>{t('landing.ml.heroBadge')}</span>
            </div>

            <TypewriterHeadline
              text={t('landing.heroTitle')}
              className="text-[34px] leading-[1.06] font-semibold tracking-[-0.03em] sm:text-[44px] lg:text-[52px] max-w-[640px]"
              style={{ color: 'var(--color-ink)' }}
            />

            <p
              className="mt-3.5 text-[15.5px] leading-[1.55] sm:text-[17px] max-w-[540px]"
              style={{ color: 'var(--color-body)' }}
            >
              {t('landing.heroSubtitle')}
            </p>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
              {isCitizen ? (
                <>
                  <Link
                    to="/citizen/submit"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[14px] no-underline hover:no-underline btn-mainline-primary"
                  >
                    <span>{t('landing.ctaSubmit')}</span>
                    <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                  </Link>
                  <Link
                    to="/citizen/overview"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                  >
                    <span>{t('nav.myWorkspace')}</span>
                  </Link>
                </>
              ) : isStaff ? (
                <>
                  <Link
                    to={staffHome}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[14px] no-underline hover:no-underline btn-mainline-primary"
                  >
                    <span>{t('nav.myWorkspace')}</span>
                    <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                  </Link>
                  <Link
                    to="/track-grievance"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                  >
                    <Search size={15} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('landing.ml.heroTrackCta')}</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/citizen/login?next=/citizen/submit"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[14px] no-underline hover:no-underline btn-mainline-primary"
                  >
                    <span>{t('landing.citizenSignInCta')}</span>
                    <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                  </Link>
                  <Link
                    to="/register"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                  >
                    <span>{t('landing.registerCitizenCta')}</span>
                  </Link>
                  <Link
                    to="/track-grievance"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-medium no-underline hover:no-underline"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    <Search size={15} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('landing.ml.heroTrackCta')}</span>
                  </Link>
                </>
              )}
            </div>

            {!user && (
              <p className="mt-3 text-[12.5px] leading-[1.45] m-0" style={{ color: 'var(--color-muted)' }}>
                {t('landing.authRequiredNote')}
              </p>
            )}
          </div>

          {/* Right column: 4 concise editorial trust points separated by dashed hairline */}
          <div className="relative flex flex-col justify-center gap-4 pt-6 lg:w-[376px] lg:shrink-0 lg:pt-0 lg:pl-10">
            <div className="hidden lg:block absolute top-0 bottom-0 left-0">
              <DashedLine orientation="vertical" fade />
            </div>
            <div className="lg:hidden absolute top-0 left-0 right-0">
              <DashedLine orientation="horizontal" fade />
            </div>

            {TRUST_HIGHLIGHTS.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.titleKey} className="flex items-start gap-3">
                  <div
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: 'var(--color-canvas)',
                      border: '1px solid var(--color-hairline)',
                      color: 'var(--color-ink)',
                    }}
                  >
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      className="text-[14px] font-semibold leading-[1.3]"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {t(item.titleKey)}
                    </h2>
                    <p
                      className="mt-0.5 text-[13px] leading-[1.4] m-0"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t(item.descKey)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Framed Product / Workflow Preview Card — top clearly visible above the fold */}
        <div
          className="mt-7 lg:mt-8 rounded-t-2xl rounded-b-2xl p-2 sm:p-2.5"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            boxShadow: '0 1px 3px rgba(9, 9, 11, 0.05)',
          }}
        >
          <div
            className="rounded-xl overflow-hidden"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
            }}
          >
            {/* Preview Top Bar */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
              style={{
                borderBottom: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-surface-soft)',
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--color-hairline-strong)' }} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--color-hairline-strong)' }} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--color-hairline-strong)' }} />
                </span>
                <span
                  className="text-[12px] font-medium truncate"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.previewWindowLabel')}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="inline-flex items-center rounded-md px-2.5 py-0.5 text-[11px] font-mono font-medium"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    color: 'var(--color-body)',
                  }}
                >
                  {t('landing.ml.previewCaseId')}
                </span>
                <span
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    color: '#047857',
                  }}
                >
                  <Clock size={12} strokeWidth={2} aria-hidden="true" />
                  {t('landing.ml.previewLiveLabel')}
                </span>
              </div>
            </div>

            {/* Preview Body */}
            <div className="p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-7">
                {/* Left: Citizen Complaint Snapshot */}
                <div className="lg:col-span-7 flex flex-col justify-center gap-3.5">
                  <p
                    className="m-0 text-[15px] leading-[1.55] font-medium sm:text-[17px]"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    {t('landing.ml.previewQuote')}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        color: 'var(--color-body)',
                        border: '1px solid var(--color-hairline)',
                      }}
                    >
                      <Languages size={13} strokeWidth={1.75} aria-hidden="true" />
                      {t('landing.ml.previewLangTag')}
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        color: 'var(--color-body)',
                        border: '1px solid var(--color-hairline)',
                      }}
                    >
                      <Camera size={13} strokeWidth={1.75} aria-hidden="true" />
                      {t('landing.ml.previewPhotoTag')}
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        color: 'var(--color-body)',
                        border: '1px solid var(--color-hairline)',
                      }}
                    >
                      <Mic size={13} strokeWidth={1.75} aria-hidden="true" />
                      {t('landing.ml.previewVoiceTag')}
                    </span>
                  </div>
                </div>

                {/* Right: Structured Routing Summary */}
                <div
                  className="lg:col-span-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-1 rounded-xl p-3.5"
                  style={{
                    backgroundColor: 'var(--color-surface-soft)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <div>
                    <p
                      className="m-0 text-[11px] uppercase tracking-[0.06em] font-medium"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.previewDeptLabel')}
                    </p>
                    <p
                      className="m-0 mt-0.5 text-[14px] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      <Building2
                        size={14}
                        strokeWidth={1.8}
                        aria-hidden="true"
                        style={{ color: 'var(--color-ink)', flexShrink: 0 }}
                      />
                      <span className="truncate">{t('landing.ml.previewDeptValue')}</span>
                    </p>
                  </div>

                  <div
                    className="pt-2.5 sm:pt-0 sm:pl-3 lg:pl-0 lg:pt-2.5 sm:border-l lg:border-l-0 lg:border-t"
                    style={{ borderColor: 'var(--color-hairline)' }}
                  >
                    <p
                      className="m-0 text-[11px] uppercase tracking-[0.06em] font-medium"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.previewPriorityLabel')}
                    </p>
                    <div className="mt-1"><PriorityBadge priority="high" label={t('landing.ml.previewPriorityValue')} /></div>
                  </div>

                  <div
                    className="pt-2.5 sm:pt-0 sm:pl-3 lg:pl-0 lg:pt-2.5 sm:border-l lg:border-l-0 lg:border-t"
                    style={{ borderColor: 'var(--color-hairline)' }}
                  >
                    <p
                      className="m-0 text-[11px] uppercase tracking-[0.06em] font-medium"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.previewSlaLabel')}
                    </p>
                    <div className="mt-1 flex items-center gap-3">
                      <span
                        className="text-[14px] font-semibold shrink-0"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {t('landing.ml.previewSlaValue')}
                      </span>
                      <div
                        className="h-1.5 flex-1 rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--color-hairline)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: '62%',
                            backgroundColor: 'var(--color-primary)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5-Step Progress Track */}
              <div
                className="mt-5 pt-4"
                style={{ borderTop: '1px solid var(--color-hairline)' }}
              >
                <div className="grid grid-cols-2 items-center gap-3 sm:grid-cols-5">
                  {PREVIEW_STAGES.map((stage, idx) => (
                    <div key={stage.key} className="inline-flex items-center gap-2">
                      <span
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold leading-none"
                        style={
                          stage.done
                            ? {
                                backgroundColor: 'var(--color-primary)',
                                color: 'var(--color-on-primary)',
                              }
                            : stage.active
                              ? {
                                  backgroundColor: 'var(--color-champagne)',
                                  color: 'var(--color-champagne-ink)',
                                  border: '1px solid var(--color-champagne-border)',
                                }
                              : {
                                  backgroundColor: 'var(--color-surface)',
                                  color: 'var(--color-muted)',
                                  border: '1px solid var(--color-hairline)',
                                }
                        }
                      >
                        {stage.done ? (
                          <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <span
                        className="text-[13px] font-medium truncate"
                        style={{
                          color: stage.done || stage.active
                            ? 'var(--color-ink)'
                            : 'var(--color-muted)',
                        }}
                      >
                        {t(stage.key)}
                      </span>
                    </div>
                  ))}
                </div>

                <p
                  className="m-0 mt-3 text-[12px]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('landing.ml.previewFooterNote')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
