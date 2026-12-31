import { ArrowRight, Menu, X } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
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
  const { user } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const dashboardPath = user ? getDefaultRouteForRole(user.role) : '/login'
  const submitPath = !user ? '/citizen/login?next=/citizen/submit'
    : user.role === 'citizen' ? '/citizen/submit' : dashboardPath
  const submitLabel = user && user.role !== 'citizen' ? t('nav.myWorkspace') : t('landing.ml.navSubmit')

  const handleSectionClick = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    setMobileOpen(false)
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth' })
    } else {
      navigate(`/#${id}`)
    }
  }

  const actions = user ? (
    <>
      <Link to={dashboardPath} onClick={() => setMobileOpen(false)}
        className="btn-mainline-secondary inline-flex min-h-10 items-center justify-center gap-2 px-4 text-[13px] font-semibold">
        Dashboard <ArrowRight size={14} aria-hidden="true" />
      </Link>
      <Link to={submitPath} onClick={() => setMobileOpen(false)}
        className="btn-mainline-primary inline-flex min-h-10 items-center justify-center gap-2 px-4 text-[13px]">
        {submitLabel} <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </>
  ) : (
    <>
      <Link to="/login" onClick={() => setMobileOpen(false)}
        className="btn-mainline-secondary inline-flex min-h-10 items-center justify-center gap-2 px-4 text-[13px] font-semibold">
        {t('landing.ml.navSignIn')}
      </Link>
      <Link to="/register" onClick={() => setMobileOpen(false)}
        className="btn-mainline-primary inline-flex min-h-10 items-center justify-center gap-2 px-4 text-[13px]">
        {t('landing.registerCitizenCta')} <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </>
  )

  return (
    <header className="fixed inset-x-0 top-0 z-40 pointer-events-none px-3 pt-3 sm:px-6 sm:pt-4">
      <nav aria-label="Primary" className="civic-nav pointer-events-auto mx-auto flex max-w-[1240px] items-center justify-between gap-3 rounded-full py-2 pl-5 pr-2.5">
        <Link to="/" className="landing-display inline-flex min-h-10 items-center gap-2 text-base font-bold tracking-tight hover:no-underline">
          <BrandLogo size={27} />
          GrievanceGuard
        </Link>
        <div className="hidden min-[1180px]:flex items-center gap-5">
          {NAV_LINKS.map(link => (
            <a key={link.id} href={link.href} onClick={e => handleSectionClick(e, link.id)}
              className="inline-flex min-h-10 items-center text-[13.5px] font-semibold hover:text-[var(--color-link)] hover:no-underline">
              {t(link.labelKey)}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <div className="hidden sm:flex"><LanguageSwitcher surface="light" /></div>
          <div className="hidden items-center gap-2 md:flex">{actions}</div>
          <button type="button" aria-expanded={mobileOpen}
            aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            onClick={() => setMobileOpen(open => !open)}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full min-[1180px]:hidden">
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>
      {mobileOpen && (
        <div className="pointer-events-auto mx-auto mt-2 max-h-[78dvh] max-w-lg overflow-auto rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4 min-[1180px]:hidden">
          <div className="flex items-center justify-between sm:hidden">
            <span className="text-xs">{t('landing.ml.navLangHint')}</span>
            <LanguageSwitcher surface="light" />
          </div>
          {NAV_LINKS.map(link => (
            <a key={link.id} href={link.href} onClick={e => handleSectionClick(e, link.id)}
              className="flex min-h-11 items-center text-sm font-medium">
              {t(link.labelKey)}
            </a>
          ))}
          <div className="mt-2 flex flex-col gap-2 md:hidden">{actions}</div>
        </div>
      )}
    </header>
  )
}
