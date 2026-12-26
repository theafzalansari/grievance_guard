import gsap from 'gsap'
import {
  ArrowRight,
  Eye,
  Languages,
  Scale,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { DashedLine } from './DashedLine'
import { HeroShowcaseCarousel } from './HeroShowcaseCarousel'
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

      {/* Subtle Forest-Green + Orange engraved shield watermark */}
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
            <stop offset="0%" stopColor="#174C3C" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#E88732" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10392E" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-shield-fill-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#174C3C" stopOpacity="0.06" />
            <stop offset="65%" stopColor="#E88732" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#10392E" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-shield-stroke-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E88732" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#237A57" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#10392E" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-shield-fill-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E88732" stopOpacity="0.09" />
            <stop offset="65%" stopColor="#237A57" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#10392E" stopOpacity="0" />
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
        <div className="flex flex-col justify-between gap-7 lg:flex-row lg:items-center lg:gap-14">
          {/* Left column: headline, subtitle, auth-aware CTAs */}
          <div className="flex-1 min-w-0">
            <div
              className="gg-hero-stagger inline-flex items-center gap-2 rounded-lg px-3 py-1 text-[12px] font-medium mb-3.5"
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
                style={{ color: 'var(--color-orange)' }}
              />
              <span>{t('landing.ml.heroBadge')}</span>
            </div>

            <TypewriterHeadline
              className="text-[34px] leading-[1.06] font-semibold tracking-[-0.03em] sm:text-[44px] lg:text-[52px] max-w-[660px]"
              style={{ color: 'var(--color-ink)' }}
            />

            <p
              className="gg-hero-stagger mt-3.5 text-[15.5px] leading-[1.55] sm:text-[17px] max-w-[560px]"
              style={{ color: 'var(--color-body)' }}
            >
              {t('landing.heroSubtitle')}
            </p>

            <div className="gg-hero-stagger mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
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

          {/* Right column: 4 concise editorial trust points */}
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
                <div key={item.titleKey} className="gg-hero-stagger flex items-start gap-3">
                  <div
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: 'var(--color-canvas)',
                      border: '1px solid var(--color-hairline)',
                      color: 'var(--color-primary)',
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

        {/* 4-Slide Automatic Visual Feature Showcase */}
        <HeroShowcaseCarousel />
      </div>
    </section>
  )
}
