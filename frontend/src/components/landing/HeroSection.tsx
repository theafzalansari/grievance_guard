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
import { HeroShowcaseCarousel } from './HeroShowcaseCarousel'
import { TypewriterHeadline } from './TypewriterHeadline'

const CivicNetworkCanvas = lazy(() => import('./CivicNetworkCanvas'))
const ShieldLogo3D = lazy(() => import('./ShieldLogo3D'))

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
      className="relative overflow-hidden landing-hero-gradient pt-28 pb-14 sm:pt-32 sm:pb-16 lg:pt-36 lg:pb-24"
      style={{ scrollMarginTop: '72px' }}
    >
      <Suspense fallback={null}>
        <CivicNetworkCanvas />
      </Suspense>

      <div className="landing-container relative z-10">
        {/* Centered DESIGN.md First-Screen Hero Composition with Big Centered 3D Shield Backdrop */}
        <div className="relative mx-auto max-w-[980px] min-h-[70svh] text-center flex flex-col items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center overflow-visible"
          >
            <div className="h-[360px] w-[360px] sm:h-[480px] sm:w-[480px] lg:h-[580px] lg:w-[580px] opacity-45">
              <Suspense fallback={null}>
                <ShieldLogo3D />
              </Suspense>
            </div>
          </div>

          <div
            className="gg-hero-stagger inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-[12px] font-medium mb-6"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline-strong)',
              color: 'var(--color-link)',
            }}
          >
            <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('landing.ml.heroBadge')}</span>
          </div>

          <TypewriterHeadline
            className="text-[38px] leading-[1.04] font-bold tracking-[-0.04em] sm:text-[60px] lg:text-[72px] xl:text-[82px]"
            style={{ color: 'var(--color-ink)' }}
          />

          <p
            className="gg-hero-stagger mt-6 text-[16px] leading-[1.6] sm:text-[20px] max-w-[700px] m-0"
            style={{ color: 'var(--color-body)' }}
          >
            {t('landing.heroSubtitle')}
          </p>

          <div className="gg-hero-stagger mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
            {isCitizen ? (
              <>
                <Link
                  to="/citizen/submit"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] no-underline hover:no-underline btn-mainline-primary"
                >
                  <span>{t('landing.ctaSubmit')}</span>
                  <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
                </Link>
                <Link
                  to="/citizen/overview"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold no-underline hover:no-underline btn-mainline-secondary"
                >
                  <span>{t('nav.myWorkspace')}</span>
                </Link>
              </>
            ) : isStaff ? (
              <>
                <Link
                  to={staffHome}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] no-underline hover:no-underline btn-mainline-primary"
                >
                  <span>{t('nav.myWorkspace')}</span>
                  <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
                </Link>
                <Link
                  to="/track-grievance"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold no-underline hover:no-underline btn-mainline-secondary"
                >
                  <Search size={16} strokeWidth={2} aria-hidden="true" />
                  <span>{t('landing.ml.heroTrackCta')}</span>
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/citizen/login?next=/citizen/submit"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] no-underline hover:no-underline btn-mainline-primary"
                >
                  <span>{t('landing.citizenSignInCta')}</span>
                  <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold no-underline hover:no-underline btn-mainline-secondary"
                >
                  <span>{t('landing.registerCitizenCta')}</span>
                </Link>
                <Link
                  to="/track-grievance"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold no-underline hover:no-underline transition-colors hover:text-[var(--color-link)]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  <Search size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{t('landing.ml.heroTrackCta')}</span>
                </Link>
              </>
            )}
          </div>

          {!user && (
            <p className="mt-4 text-[13px] leading-[1.5] m-0" style={{ color: 'var(--color-muted)' }}>
              {t('landing.authRequiredNote')}
            </p>
          )}
        </div>

        {/* 4-Column Architectural Trust Strip */}
        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_HIGHLIGHTS.map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.titleKey}
                className="gg-hero-stagger flex items-start gap-3 rounded-xl p-4"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <div
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: 'var(--color-surface-soft)',
                    border: '1px solid var(--color-hairline)',
                    color: 'var(--color-link)',
                  }}
                >
                  <Icon size={16} strokeWidth={1.85} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    className="text-[14px] font-semibold leading-[1.3] m-0"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    {t(item.titleKey)}
                  </h2>
                  <p
                    className="mt-1 text-[12.5px] leading-[1.45] m-0"
                    style={{ color: 'var(--color-body)' }}
                  >
                    {t(item.descKey)}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        {/* 4-Slide Automatic Visual Feature Showcase */}
        <HeroShowcaseCarousel />
      </div>
    </section>
  )
}
