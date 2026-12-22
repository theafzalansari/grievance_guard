import { ArrowRight, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../contexts/LanguageContext'
import { LanguageSwitcher } from '../LanguageSwitcher'
import { ThemeToggle } from '../ThemeToggle'

const NAV_LINKS = [
  { href: '#how-it-works', labelKey: 'landing.ml.navHowItWorks' },
  { href: '#features', labelKey: 'landing.ml.navFeatures' },
  { href: '#departments', labelKey: 'landing.ml.navDepartments' },
  { href: '#faq', labelKey: 'landing.ml.navFaq' },
] as const

export function LandingNavbar() {
  const { t } = useLanguage()
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <header className="fixed top-0 left-0 right-0 z-40 pointer-events-none px-3 pt-4 sm:px-6 sm:pt-5">
      <div
        className="pointer-events-auto mx-auto w-full max-w-fit rounded-full px-3.5 py-1.5 shadow-sm backdrop-blur-md transition-colors duration-200 sm:px-4"
        style={{
          backgroundColor: 'var(--color-navbar-bg)',
          border: '1px solid var(--color-hairline)',
          boxShadow: '0 2px 10px rgba(9, 9, 11, 0.05)',
        }}
      >
        <nav
          aria-label="Primary"
          className="flex items-center justify-between gap-3 sm:gap-5"
        >
          {/* Left: Brand Logo Lockup */}
          <Link
            to="/"
            className="inline-flex min-h-[44px] md:min-h-0 md:h-9 shrink-0 items-center gap-2 no-underline hover:no-underline pl-1"
            style={{ color: 'var(--color-ink)' }}
          >
            <img
              src="/images/grievanceguard-icon.svg"
              alt="GrievanceGuard"
              width={24}
              height={24}
              className="shrink-0"
            />
            <span
              className="landing-display text-[15px] font-semibold tracking-[-0.025em] whitespace-nowrap"
              style={{ color: 'var(--color-ink)' }}
            >
              GrievanceGuard
            </span>
          </Link>

          {/* Center: Minimal Editorial Links */}
          <div className="hidden lg:flex items-center gap-5">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex h-9 items-center whitespace-nowrap text-[13.5px] font-medium no-underline transition-colors hover:no-underline hover:text-[var(--color-ink)]"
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

            <Link
              to="/login"
              className="hidden md:inline-flex md:h-9 items-center justify-center whitespace-nowrap rounded-lg px-3.5 text-[13.5px] font-medium no-underline hover:no-underline btn-mainline-secondary"
            >
              {t('landing.ml.navSignIn')}
            </Link>

            <Link
              to="/submit-grievance"
              className="hidden sm:inline-flex min-h-[44px] md:min-h-0 md:h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[13.5px] no-underline hover:no-underline btn-mainline-primary"
            >
              <span>{t('landing.ml.navSubmit')}</span>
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
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-2.5 text-[15px] font-medium no-underline transition-colors hover:no-underline hover:bg-[var(--color-surface)]"
                style={{ color: 'var(--color-ink)' }}
              >
                {t(link.labelKey)}
              </a>
            ))}

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg px-5 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
              >
                {t('landing.ml.navSignIn')}
              </Link>
              <Link
                to="/submit-grievance"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-5 text-[14px] no-underline hover:no-underline btn-mainline-primary"
              >
                <span>{t('landing.ml.navSubmit')}</span>
                <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
