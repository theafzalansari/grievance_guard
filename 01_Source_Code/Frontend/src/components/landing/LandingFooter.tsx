import { ArrowRight, Phone, Search } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useOptionalAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../../services/authService'
import { BrandLogo } from '../BrandLogo'

export function LandingFooter() {
  const auth = useOptionalAuth()
  const user = auth?.user ?? null
  const { t } = useLanguage()
  const location = useLocation()
  const navigate = useNavigate()
  const isCitizen = user?.role === 'citizen'
  const isStaff = Boolean(user && user.role !== 'citizen')
  const staffHome = user ? getDefaultRouteForRole(user.role) : '/app/overview'

  const handleSectionClick = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth' })
    } else {
      navigate(`/#${id}`)
    }
  }

  return (
    <footer
      style={{
        backgroundColor: 'var(--color-surface)',
        borderTop: '1px solid var(--color-hairline)',
      }}
    >
      {/* Minimal Editorial Closing CTA Band */}
      <div className="landing-container py-16 sm:py-20 text-center">
        <h2
          className="mx-auto max-w-[600px] text-[28px] leading-[1.14] font-semibold tracking-[-0.025em] sm:text-[36px] lg:text-[42px]"
          style={{ color: 'var(--color-ink)' }}
        >
          {t('landing.ml.footerCtaTitle')}
        </h2>
        <p
          className="mx-auto m-0 mt-4 max-w-[520px] text-[15px] leading-[1.6] sm:text-[16px]"
          style={{ color: 'var(--color-muted)' }}
        >
          {t('landing.ml.footerCtaSubtitle')}
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:items-center">
          {isCitizen ? (
            <Link
              to="/citizen/submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 text-[14px] font-medium no-underline hover:no-underline btn-mainline-primary"
            >
              <span>{t('landing.ctaSubmit')}</span>
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </Link>
          ) : isStaff ? (
            <Link
              to={staffHome}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 text-[14px] font-medium no-underline hover:no-underline btn-mainline-primary"
            >
              <span>{t('nav.myWorkspace')}</span>
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </Link>
          ) : (
            <>
              <Link
                to="/citizen/login?next=/citizen/submit"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 text-[14px] font-medium no-underline hover:no-underline btn-mainline-primary"
              >
                <span>{t('landing.citizenSignInCta')}</span>
                <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
              >
                <span>{t('landing.registerCitizenCta')}</span>
              </Link>
            </>
          )}

          <Link
            to="/track-grievance"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 text-[14px] font-medium no-underline hover:no-underline btn-mainline-secondary"
          >
            <Search size={15} strokeWidth={1.9} aria-hidden="true" />
            <span>{t('landing.ml.heroTrackCta')}</span>
          </Link>
        </div>
        {!user && (
          <p className="mx-auto m-0 mt-3 max-w-[520px] text-[12.5px] leading-[1.45]" style={{ color: 'var(--color-muted)' }}>
            {t('landing.authRequiredNote')}
          </p>
        )}
      </div>

      {/* Multi-Column Hairline Footer Links */}
      <div
        style={{
          borderTop: '1px solid var(--color-hairline)',
          backgroundColor: 'var(--color-canvas)',
        }}
      >
        <div className="landing-container py-12 sm:py-14">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            {/* Brand Column */}
            <div className="lg:col-span-5">
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center gap-2 no-underline hover:no-underline"
                style={{ color: 'var(--color-ink)' }}
              >
                <BrandLogo size={26} />
                <span
                  className="landing-display text-[17px] font-semibold tracking-[-0.025em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  GrievanceGuard
                </span>
              </Link>
              <p
                className="m-0 mt-3 max-w-[360px] text-[14px] leading-[1.6]"
                style={{ color: 'var(--color-muted)' }}
              >
                {t('footer.description')}
              </p>
              <a
                href="tel:02048565479"
                className="mt-4 inline-flex items-center gap-2 text-[14px] font-medium no-underline hover:underline"
                style={{ color: 'var(--color-ink)' }}
              >
                <Phone size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('footer.ivrLabel')}: 02048565479</span>
              </a>
            </div>

            {/* Link Columns */}
            <div className="lg:col-span-7 grid grid-cols-2 gap-8 sm:grid-cols-3">
              <div>
                <h3
                  className="text-[12px] font-semibold uppercase tracking-[0.06em] mb-3.5"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.ml.footerCitizensCol')}
                </h3>
                <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
                  {isCitizen ? (
                    <li>
                      <Link
                        to="/citizen/submit"
                        className="text-[14px] no-underline hover:underline"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        {t('landing.ctaSubmit')}
                      </Link>
                    </li>
                  ) : isStaff ? (
                    <li>
                      <Link
                        to={staffHome}
                        className="text-[14px] no-underline hover:underline"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        {t('nav.myWorkspace')}
                      </Link>
                    </li>
                  ) : (
                    <>
                      <li>
                        <Link
                          to="/citizen/login?next=/citizen/submit"
                          className="text-[14px] no-underline hover:underline"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          {t('landing.citizenSignInCta')}
                        </Link>
                      </li>
                      <li>
                        <Link
                          to="/register"
                          className="text-[14px] no-underline hover:underline"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          {t('landing.registerCitizenCta')}
                        </Link>
                      </li>
                    </>
                  )}
                  <li>
                    <Link
                      to="/track-grievance"
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('nav.trackGrievance')}
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3
                  className="text-[12px] font-semibold uppercase tracking-[0.06em] mb-3.5"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.ml.footerAccessCol')}
                </h3>
                <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
                  <li>
                    <Link
                      to="/login"
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.footerSignInLink')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/register"
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.footerRegisterLink')}
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3
                  className="text-[12px] font-semibold uppercase tracking-[0.06em] mb-3.5"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t('landing.ml.footerExploreCol')}
                </h3>
                <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
                  <li>
                    <a
                      href="/#how-it-works"
                      onClick={(e) => handleSectionClick(e, 'how-it-works')}
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.navHowItWorks')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="/#features"
                      onClick={(e) => handleSectionClick(e, 'features')}
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.navFeatures')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="/#departments"
                      onClick={(e) => handleSectionClick(e, 'departments')}
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.navDepartments')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="/#faq"
                      onClick={(e) => handleSectionClick(e, 'faq')}
                      className="text-[14px] no-underline hover:underline"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {t('landing.ml.navFaq')}
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div
            className="mt-10 pt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <p className="m-0 text-[12px]" style={{ color: 'var(--color-muted)' }}>
              {t('footer.copyright')}
            </p>
            <div className="flex flex-wrap items-center gap-4 text-[12px]">
              <a
                href="/#faq"
                onClick={(e) => handleSectionClick(e, 'faq')}
                className="no-underline hover:underline"
                style={{ color: 'var(--color-muted)' }}
              >
                {t('landing.ml.navFaq')}
              </a>
              <Link
                to="/login"
                className="no-underline hover:underline"
                style={{ color: 'var(--color-muted)' }}
              >
                {t('landing.ml.footerSignInLink')}
              </Link>
              <span style={{ color: 'var(--color-muted)' }}>
                {t('landing.ml.footerNote')}
              </span>
            </div>
          </div>

          {/* Oversized Editorial GRIEVANCEGUARD Signature Wordmark */}
          <div
            className="gg-wordmark-3d-stage gg-footer-wordmark-parallax mt-12 pt-8 flex items-center justify-center gap-3 sm:gap-5"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
            data-testid="footer-3d-wordmark"
          >
            <BrandLogo size={48} className="hidden md:block shrink-0 opacity-90" />
            <span aria-hidden="true" className="gg-wordmark-3d">
              GRIEVANCEGUARD
            </span>
          </div>
        </div>
      </div>
    </footer>
  )
}
