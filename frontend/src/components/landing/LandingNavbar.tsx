import { ArrowRight, Menu, X } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { BrandLogo } from '../BrandLogo'
import { LanguageSwitcher } from '../LanguageSwitcher'
import { ThemeToggle } from '../ThemeToggle'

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
  const [hiddenOnScroll, setHiddenOnScroll] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const lastScrollYRef = useRef(0)
  const dashboardPath = user ? getDefaultRouteForRole(user.role) : null
  const isLoggedOut = status === 'unauthenticated'

  useEffect(() => {
    if (typeof window === 'undefined') return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const onScroll = () => {
      const currentY = window.scrollY || 0
      setScrolled(currentY > 24)

      if (reducedMotion || mobileOpen) {
        setHiddenOnScroll(false)
        lastScrollYRef.current = currentY
        return
      }

      if (currentY < 64) {
        setHiddenOnScroll(false)
        lastScrollYRef.current = currentY
        return
      }

      const delta = currentY - lastScrollYRef.current
      if (delta > 10 && currentY > 96) {
        setHiddenOnScroll(true)
        lastScrollYRef.current = currentY
      } else if (delta < -8) {
        setHiddenOnScroll(false)
        lastScrollYRef.current = currentY
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [mobileOpen])

  const handleSectionClick = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    setMobileOpen(false)
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth' })
    } else {
      navigate(`/#${id}`)
    }
  }

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 pointer-events-none px-3 pt-3 sm:px-6 sm:pt-4 transition-transform duration-300 ease-out ${
        hiddenOnScroll ? '-translate-y-[130%]' : 'translate-y-0'
      }`}
    >
      <div
        className="pointer-events-auto mx-auto w-full max-w-[1180px] rounded-2xl px-4 py-2 backdrop-blur-md transition-all duration-200 sm:px-5"
        style={{
          backgroundColor: scrolled ? 'var(--color-navbar-bg-scrolled)' : 'var(--color-navbar-bg)',
          border: '1px solid var(--color-hairline-strong)',
          boxShadow: scrolled
            ? '0 10px 30px rgba(9, 9, 11, 0.10)'
            : '0 4px 16px rgba(9, 9, 11, 0.06)',
        }}
      >
        <nav
          aria-label="Primary"
          className="flex items-center justify-between gap-3 sm:gap-5"
        >
          {/* Left: Brand Logo Lockup */}
          <Link
            to="/"
            className="inline-flex min-h-[44px] md:min-h-0 md:h-9 shrink-0 items-center gap-2.5 no-underline hover:no-underline pl-1"
            style={{ color: 'var(--color-ink)' }}
          >
            <BrandLogo size={24} />
            <span
              className="landing-display text-[15.5px] font-bold tracking-[-0.025em] whitespace-nowrap"
              style={{ color: 'var(--color-ink)' }}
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
                className="inline-flex h-9 items-center whitespace-nowrap text-[13.5px] font-semibold no-underline transition-colors hover:no-underline hover:text-[var(--color-ink)]"
                style={{ color: 'var(--color-body)' }}
              >
                {t(link.labelKey)}
              </a>
            ))}
          </div>

          {/* Right: Theme Toggle + Language Switcher + CTAs */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5">
              <ThemeToggle />
              <LanguageSwitcher />
            </div>

            {dashboardPath ? (
              <Link
                to={dashboardPath}
                className="hidden md:inline-flex md:h-8 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium no-underline hover:no-underline btn-mainline-secondary"
              >
                <span>Dashboard</span>
                <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
              </Link>
            ) : isLoggedOut ? (
              <Link
                to="/login"
                className="hidden md:inline-flex md:h-8 items-center justify-center whitespace-nowrap rounded-lg px-3 text-[13px] font-medium no-underline hover:no-underline btn-mainline-secondary"
              >
                {t('landing.ml.navSignIn')}
              </Link>
            ) : null}

            <Link
              to={user?.role === 'citizen' ? '/citizen/submit' : dashboardPath ?? '/register'}
              className="hidden sm:inline-flex min-h-[40px] md:min-h-0 md:h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] no-underline hover:no-underline btn-mainline-primary"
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
              className="inline-flex lg:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-[var(--color-surface)]"
              style={{
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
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
          className="pointer-events-auto lg:hidden mx-auto mt-2.5 max-w-[480px] rounded-2xl p-4 shadow-md"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
          }}
        >
          <div className="flex flex-col gap-1">
            <div
              className="flex items-center justify-between gap-3 pb-3 mb-1"
              style={{ borderBottom: '1px solid var(--color-hairline)' }}
            >
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-muted)' }}
              >
                {t('landing.ml.navLangHint')}
              </span>
              <div className="flex items-center gap-2">
                <ThemeToggle />
                <LanguageSwitcher />
              </div>
            </div>

            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleSectionClick(e, link.id)}
                className="flex min-h-[44px] items-center rounded-lg px-2.5 text-[15px] font-medium no-underline transition-colors hover:no-underline hover:bg-[var(--color-surface)]"
                style={{ color: 'var(--color-ink)' }}
              >
                {t(link.labelKey)}
              </a>
            ))}

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              {dashboardPath ? (
                <Link
                  to={dashboardPath}
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-lg px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                >
                  <span>Dashboard</span>
                  <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                </Link>
              ) : isLoggedOut ? (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
                >
                  {t('landing.ml.navSignIn')}
                </Link>
              ) : null}
              <Link
                to={user?.role === 'citizen' ? '/citizen/submit' : dashboardPath ?? '/register'}
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-5 text-[14px] no-underline hover:no-underline btn-mainline-primary"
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
