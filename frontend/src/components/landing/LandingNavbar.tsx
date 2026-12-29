import { ArrowRight, Menu, X } from 'lucide-react'
import { useEffect, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { BrandLogo } from '../BrandLogo'
import { LanguageSwitcher } from '../LanguageSwitcher'

const NAV_LINKS = [
  { id: 'how-it-works', href: '/#how-it-works', labelKey: 'landing.ml.navHowItWorks' },
  { id: 'features', href: '/#features', labelKey: 'landing.ml.navFeatures' },
  { id: 'departments', href: '/#departments', labelKey: 'landing.ml.navDepartments' },
  { id: 'faq', href: '/#faq', labelKey: 'landing.ml.navFaq' },
] as const

export function LandingNavbar() {
  const { status, user } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [surfaceMode, setSurfaceMode] = useState<'dark' | 'light'>('dark')
  const dashboardPath = user ? getDefaultRouteForRole(user.role) : null
  const isLoggedOut = status === 'unauthenticated'

  // Detect whether the navbar sits over a dark or light section
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const sections = Array.from(
      document.querySelectorAll<HTMLElement>('[data-surface]'),
    )

    const detectActiveSurface = () => {
      const probeY = 44
      for (const sec of sections) {
        const rect = sec.getBoundingClientRect()
        if (rect.top <= probeY && rect.bottom >= probeY) {
          const attr = sec.getAttribute('data-surface')
          if (attr === 'light' || attr === 'dark') {
            setSurfaceMode(attr)
          }
          return
        }
      }
    }

    // Coalesce scroll/observer bursts into a single layout read per frame
    // to avoid forced synchronous reflows.
    let rafId = 0
    const scheduleDetect = () => {
      if (rafId !== 0) return
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        detectActiveSurface()
      })
    }

    let observer: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(scheduleDetect, {
        rootMargin: '-32px 0px -88% 0px',
        threshold: [0, 0.1],
      })
      sections.forEach((el) => observer?.observe(el))
    }

    detectActiveSurface()
    window.addEventListener('scroll', scheduleDetect, { passive: true })
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId)
      observer?.disconnect()
      window.removeEventListener('scroll', scheduleDetect)
    }
  }, [location.pathname])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onScroll = () => {
      setScrolled((window.scrollY || 0) > 24)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const handleSectionClick = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    setMobileOpen(false)
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth' })
    } else {
      navigate(`/#${id}`)
    }
  }

  const isDarkSurface = surfaceMode === 'dark'
  const navTextColor = isDarkSurface ? '#FFFFFF' : '#080D0A'
  const navLinkColor = isDarkSurface ? '#DCE7E0' : '#24382D'

  return (
    <header
      data-navbar-surface={surfaceMode}
      className="fixed top-0 left-0 right-0 z-40 pointer-events-none px-3 pt-3 sm:px-6 sm:pt-4 transition-all duration-300 ease-out"
    >
      <div
        className="pointer-events-auto mx-auto w-full max-w-[1180px] rounded-full px-4 py-2 backdrop-blur-xl transition-all duration-300 sm:px-5"
        style={
          isDarkSurface
            ? {
                backgroundColor: scrolled ? 'rgba(8, 13, 10, 0.88)' : 'rgba(8, 13, 10, 0.72)',
                border: '1px solid rgba(53, 168, 91, 0.32)',
                boxShadow: scrolled
                  ? '0 14px 36px -10px rgba(0, 0, 0, 0.55), 0 0 24px -6px rgba(53, 168, 91, 0.25)'
                  : '0 8px 24px -8px rgba(0, 0, 0, 0.45), 0 0 18px -6px rgba(53, 168, 91, 0.18)',
              }
            : {
                backgroundColor: scrolled ? 'rgba(255, 255, 255, 0.92)' : 'rgba(247, 245, 236, 0.86)',
                border: '1px solid rgba(18, 61, 43, 0.18)',
                boxShadow: scrolled
                  ? '0 12px 32px -10px rgba(8, 13, 10, 0.16)'
                  : '0 6px 20px -8px rgba(8, 13, 10, 0.10)',
              }
        }
      >
        <nav aria-label="Primary" className="flex items-center justify-between gap-3 sm:gap-5">
          {/* Left: Brand Logo Lockup */}
          <Link
            to="/"
            className="inline-flex min-h-[44px] md:min-h-0 md:h-9 shrink-0 items-center gap-2.5 no-underline hover:no-underline pl-1"
            style={{ color: navTextColor }}
          >
            <BrandLogo size={24} />
            <span
              className="landing-display text-[15.5px] font-bold tracking-[-0.025em] whitespace-nowrap"
              style={{ color: navTextColor }}
            >
              GrievanceGuard
            </span>
          </Link>

          {/* Center: Bold Editorial Links */}
          <div className="hidden lg:flex items-center gap-5">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleSectionClick(e, link.id)}
                className="inline-flex h-9 items-center whitespace-nowrap text-[13.5px] font-semibold no-underline transition-colors hover:no-underline hover:opacity-80"
                style={{ color: navLinkColor }}
              >
                {t(link.labelKey)}
              </a>
            ))}
          </div>

          {/* Right: Language Switcher + CTAs (No Public Theme Toggle) */}
          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <div className="hidden sm:flex items-center gap-1.5">
              <LanguageSwitcher surface={surfaceMode} />
            </div>

            {dashboardPath ? (
              <Link
                to={dashboardPath}
                className="hidden md:inline-flex md:h-8 items-center justify-center gap-1 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium no-underline hover:no-underline transition-colors"
                style={{
                  backgroundColor: isDarkSurface ? 'rgba(255,255,255,0.08)' : 'rgba(18,61,43,0.08)',
                  border: isDarkSurface
                    ? '1px solid rgba(255,255,255,0.16)'
                    : '1px solid rgba(18,61,43,0.2)',
                  color: navTextColor,
                }}
              >
                <span>Dashboard</span>
                <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
              </Link>
            ) : isLoggedOut ? (
              <Link
                to="/login"
                className="hidden md:inline-flex md:h-8 items-center justify-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium no-underline hover:no-underline transition-colors"
                style={{
                  backgroundColor: isDarkSurface ? 'rgba(255,255,255,0.08)' : 'rgba(18,61,43,0.08)',
                  border: isDarkSurface
                    ? '1px solid rgba(255,255,255,0.16)'
                    : '1px solid rgba(18,61,43,0.2)',
                  color: navTextColor,
                }}
              >
                {t('landing.ml.navSignIn')}
              </Link>
            ) : null}

            <Link
              to={user?.role === 'citizen' ? '/citizen/submit' : dashboardPath ?? '/register'}
              className="hidden sm:inline-flex min-h-[40px] md:min-h-0 md:h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] no-underline hover:no-underline btn-mainline-primary"
            >
              <span>
                {user?.role === 'citizen'
                  ? t('landing.ml.navSubmit')
                  : dashboardPath
                    ? t('nav.myWorkspace')
                    : t('landing.registerCitizenCta')}
              </span>
              <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
              aria-expanded={mobileOpen}
              className="inline-flex lg:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full cursor-pointer transition-colors"
              style={{
                border: isDarkSurface
                  ? '1px solid rgba(255,255,255,0.2)'
                  : '1px solid rgba(18,61,43,0.2)',
                backgroundColor: isDarkSurface ? 'rgba(18,61,43,0.4)' : 'rgba(255,255,255,0.85)',
                color: navTextColor,
              }}
            >
              {mobileOpen ? (
                <X size={18} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileOpen && (
        <div
          className="pointer-events-auto lg:hidden mx-auto mt-2.5 max-w-[480px] rounded-2xl p-4 shadow-xl backdrop-blur-xl"
          style={{
            backgroundColor: isDarkSurface ? 'rgba(8, 13, 10, 0.96)' : 'rgba(255, 255, 255, 0.96)',
            border: isDarkSurface
              ? '1px solid rgba(53, 168, 91, 0.3)'
              : '1px solid rgba(18, 61, 43, 0.18)',
            color: navTextColor,
          }}
        >
          <div className="flex flex-col gap-1">
            <div
              className="flex items-center justify-between gap-3 pb-3 mb-1"
              style={{
                borderBottom: isDarkSurface
                  ? '1px solid rgba(255,255,255,0.12)'
                  : '1px solid rgba(18,61,43,0.12)',
              }}
            >
              <span
                className="text-[12px] font-medium"
                style={{ color: isDarkSurface ? '#9BB0A3' : '#4C6255' }}
              >
                {t('landing.ml.navLangHint')}
              </span>
              <LanguageSwitcher surface={surfaceMode} />
            </div>

            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleSectionClick(e, link.id)}
                className="flex min-h-[44px] items-center rounded-lg px-2.5 text-[15px] font-medium no-underline transition-colors hover:no-underline"
                style={{ color: navTextColor }}
              >
                {t(link.labelKey)}
              </a>
            ))}

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              {dashboardPath ? (
                <Link
                  to={dashboardPath}
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-full px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                >
                  <span>Dashboard</span>
                  <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                </Link>
              ) : isLoggedOut ? (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                >
                  {t('landing.ml.navSignIn')}
                </Link>
              ) : null}
              <Link
                to={user?.role === 'citizen' ? '/citizen/submit' : dashboardPath ?? '/register'}
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full px-5 text-[14px] no-underline hover:no-underline btn-mainline-primary"
              >
                <span>
                  {user?.role === 'citizen'
                    ? t('landing.ml.navSubmit')
                    : dashboardPath
                      ? t('nav.myWorkspace')
                      : t('landing.registerCitizenCta')}
                </span>
                <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
