import gsap from 'gsap'
import {
  ArrowRight,
  FilePenLine,
  Phone,
  Route,
  CircleCheck,
  Search,
  ShieldCheck,
  ClipboardList,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { HeroShowcaseCarousel } from './HeroShowcaseCarousel'
import { TypewriterHeadline } from './TypewriterHeadline'
import { CivicSkyline } from './CivicSkyline'

const STEPS = [
  { icon: FilePenLine, title: 'landing.ml.bento1Title', detail: 'landing.ml.flow1Desc' },
  { icon: Route, title: 'landing.ml.flow3Heading', detail: 'landing.ml.flow3Desc' },
  { icon: ClipboardList, title: 'landing.ml.heroTrackCta', detail: 'landing.ml.flow4Desc' },
  { icon: CircleCheck, title: 'landing.ml.flow5Heading', detail: 'landing.ml.flow5Desc' },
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
      className="civic-hero relative pb-12"
    >
      <div className="relative">
        <CivicSkyline />
        <div className="landing-container relative flex flex-col items-center text-center">
          <div
            className="gg-hero-stagger inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold mb-6"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-link)',
            }}
          >
            <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('landing.ml.heroBadge')}</span>
          </div>

          <TypewriterHeadline
            className="civic-title"
            style={{ color: 'var(--color-ink)' }}
          />

          <p
            className="gg-hero-stagger m-0 mt-5 max-w-[640px] text-base leading-[1.65] sm:text-[17px] text-pretty"
            style={{ color: 'var(--color-body)' }}
          >
            {t('landing.heroSubtitle')}
          </p>

          <div className="gg-hero-stagger mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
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
                  <span>{t('nav.trackGrievance')}</span>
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
                  className="btn-mainline-secondary inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold no-underline hover:no-underline"
                >
                  <span>{t('landing.registerCitizenCta')}</span>
                </Link>
                <Link
                  to="/track-grievance"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold no-underline hover:no-underline"
                  style={{ color: 'var(--color-ink)' }}
                >
                  <Search size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{t('landing.ml.heroTrackCta')}</span>
                </Link>
              </>
            )}
          </div>

          {!user && (
            <p className="m-0 mt-3 text-[12.5px]" style={{ color: 'var(--color-muted)' }}>
              Citizen sign-in is required before submitting a grievance. Public tracking remains open without sign-in.
            </p>
          )}

          <div className="gg-hero-stagger mt-4 flex justify-center">
            <a
              href="tel:02048565479"
              className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-medium no-underline hover:underline"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-ink)',
              }}
            >
              <Phone size={14} strokeWidth={1.85} aria-hidden="true" />
              <span>{t('footer.ivrLabel')}: 02048565479</span>
            </a>
          </div>
        </div>
      </div>

      <div className="landing-container relative">
        <ol className="civic-steps m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, detail }, index) => (
            <li key={title} className="rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                  <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <span className="font-mono text-xs text-[var(--color-muted)]">0{index + 1}</span>
              </div>
              <h2 className="text-base font-bold leading-snug tracking-tight">{t(title)}</h2>
              <p className="m-0 mt-1 text-[13px]">{t(detail)}</p>
            </li>
          ))}
        </ol>
        <HeroShowcaseCarousel />
      </div>
    </section>
  )
}
