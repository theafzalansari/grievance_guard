import { ArrowRight, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useOptionalAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import type { TranslationKey } from '../i18n/translations'
import { getDefaultRouteForRole } from '../services/authService'
import { Button } from './Button'
import { LanguageSwitcher } from './LanguageSwitcher'
import { ThemeToggle } from './ThemeToggle'

const LANDING_LINKS: ReadonlyArray<{ key: TranslationKey; href: string }> = [
  { key: 'nav.overview', href: '#overview' },
  { key: 'nav.howItWorks', href: '#how-it-works' },
  { key: 'nav.features', href: '#features' },
  { key: 'nav.responsibleAi', href: '#responsible-ai' },
] as const

interface NavbarProps {
  fixed?: boolean
}

export function Navbar({ fixed = false }: NavbarProps) {
  const navigate = useNavigate()
  const auth = useOptionalAuth()
  const { t } = useLanguage()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 12)
    }

    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <header
      className={`${fixed ? 'fixed left-0 right-0' : 'sticky'} top-3 sm:top-4 z-30 w-full pointer-events-none px-3 sm:px-6`}
    >
      <div
        className="mx-auto pointer-events-auto transition-all duration-200"
        style={{
          maxWidth: 'var(--container-max-width)',
          borderRadius: mobileMenuOpen ? '16px' : '12px',
          backgroundColor: scrolled
            ? 'var(--color-navbar-bg-scrolled)'
            : 'var(--color-navbar-bg)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid var(--color-hairline)',
        }}
      >
        <nav
          aria-label="Primary"
          className="flex items-center justify-between gap-4 px-4 sm:px-6 py-2"
          style={{ minHeight: '56px' }}
        >
          {/* Left: Original Logo */}
          <Link
            to="/"
            className="inline-flex items-center gap-2 no-underline hover:no-underline shrink-0"
            style={{ minHeight: 'var(--target-min-height)', color: 'var(--color-ink)' }}
          >
            <img
              src="/images/grievanceguard-icon.svg"
              alt="GrievanceGuard"
              width={26}
              height={26}
              className="shrink-0"
            />
            <span
              className="text-[17px] font-semibold tracking-[-0.02em]"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--color-ink)' }}
            >
              GrievanceGuard
            </span>
          </Link>

          {/* Center: Product Navigation Links */}
          <div className="hidden md:flex items-center gap-6 lg:gap-8">
            {LANDING_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex items-center type-body-sm no-underline hover:no-underline transition-opacity hover:opacity-70"
                style={{
                  minHeight: 'var(--target-min-height)',
                  color: 'var(--color-ink)',
                  fontWeight: 500,
                }}
              >
                {t(link.key)}
              </a>
            ))}
          </div>

          {/* Right: Language, Track Grievance, Sign In CTA & Mobile Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
            <Link
              to="/track-grievance"
              className="hidden sm:inline-flex items-center type-body-sm px-3 no-underline hover:no-underline transition-opacity hover:opacity-70"
              style={{
                minHeight: 'var(--target-min-height)',
                color: 'var(--color-ink)',
                fontWeight: 500,
              }}
            >
              {t('nav.trackGrievance')}
            </Link>
            <Button
              variant="primary"
              onClick={() =>
                navigate(auth?.user ? getDefaultRouteForRole(auth.user.role) : '/login')
              }
              className="hidden sm:inline-flex"
            >
              <span>{auth?.user ? t('nav.myWorkspace') : t('nav.signIn')}</span>
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </Button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
              aria-expanded={mobileMenuOpen}
              className="inline-flex md:hidden items-center justify-center cursor-pointer transition-colors rounded-lg"
              style={{
                minWidth: 'var(--target-min-height)',
                minHeight: 'var(--target-min-height)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            >
              {mobileMenuOpen ? (
                <X size={18} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div
            className="md:hidden px-4 pb-4 pt-2 flex flex-col gap-1"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Language
              </span>
              <div className="flex items-center gap-2">
                <LanguageSwitcher />
                <ThemeToggle />
              </div>
            </div>
            {LANDING_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center px-3 type-body-md no-underline rounded-xl transition-colors"
                style={{
                  minHeight: 'var(--target-min-height)',
                  color: 'var(--color-ink)',
                }}
              >
                {t(link.key)}
              </a>
            ))}
            <div className="pt-2">
              <Button
                variant="primary"
                className="w-full"
                onClick={() => {
                  setMobileMenuOpen(false)
                  navigate(auth?.user ? getDefaultRouteForRole(auth.user.role) : '/login')
                }}
              >
                <span>{auth?.user ? t('nav.myWorkspace') : t('nav.signIn')}</span>
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}
