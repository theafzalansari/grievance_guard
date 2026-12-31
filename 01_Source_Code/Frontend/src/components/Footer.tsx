import { ArrowRight, Phone } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { BrandLogo } from './BrandLogo'
import { Button } from './Button'
import { Container } from './Container'

interface FooterProps {
  variant?: 'landing' | 'compact'
}

export function Footer({ variant = 'landing' }: FooterProps) {
  const navigate = useNavigate()
  const { t } = useLanguage()

  if (variant === 'compact') {
    return (
      <footer
        style={{
          backgroundColor: 'var(--color-surface)',
          borderTop: '1px solid var(--color-hairline)',
          paddingTop: 'var(--space-lg)',
          paddingBottom: 'var(--space-lg)',
        }}
      >
        <Container>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <BrandLogo size={18} />
              <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                {t('footer.compactTagline')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href="tel:02048565479"
                className="type-body-xs inline-flex items-center gap-1.5 no-underline hover:underline"
                style={{ color: 'var(--color-body)' }}
              >
                <Phone size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('footer.ivrLabel')}: 02048565479</span>
              </a>
              <Link
                to="/"
                className="type-body-xs no-underline hover:underline"
                style={{ color: 'var(--color-muted)' }}
              >
                {t('footer.publicOverview')}
              </Link>
            </div>
          </div>
        </Container>
      </footer>
    )
  }

  return (
    <footer
      className="relative w-full footer-hero-bg"
      style={{
        borderTop: '1px solid var(--color-hairline)',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 footer-readability-overlay"
      />

      <div
        className="relative z-10"
        style={{
          paddingTop: '64px',
          paddingBottom: 'var(--space-xxl)',
        }}
      >
        <Container>
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            {/* Brand & Explore Platform CTA */}
            <div className="lg:col-span-5 flex flex-col items-start gap-4">
              <Link
                to="/"
                className="inline-flex items-center gap-2 no-underline hover:no-underline"
                style={{ minHeight: 'var(--target-min-height)', color: 'var(--color-ink)' }}
              >
                <BrandLogo size={28} />
                <span
                  className="text-[19px] font-semibold tracking-[-0.025em]"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--color-ink)' }}
                >
                  GrievanceGuard
                </span>
              </Link>

              <p
                className="type-body-sm m-0"
                style={{ color: 'var(--color-body)', maxWidth: '380px' }}
              >
                {t('footer.description')}
              </p>

              <a
                href="tel:02048565479"
                className="type-body-sm inline-flex items-center gap-2 font-medium no-underline hover:underline"
                style={{ color: 'var(--color-ink)' }}
              >
                <Phone size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('footer.ivrLabel')}: 02048565479</span>
              </a>

              <div className="pt-1">
                <Button variant="primary" onClick={() => navigate('/login')}>
                  <span>{t('footer.exploreBtn')}</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Navigation Columns */}
            <div className="lg:col-span-7 grid grid-cols-1 gap-8 sm:grid-cols-3">
              <div>
                <h2
                  className="type-body-xs m-0 mb-3"
                  style={{
                    color: 'var(--color-ink)',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  {t('footer.productCol')}
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  <li>
                    <a
                      href="#overview"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('nav.overview')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="#how-it-works"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('nav.howItWorks')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="#features"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('nav.features')}
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <h2
                  className="type-body-xs m-0 mb-3"
                  style={{
                    color: 'var(--color-ink)',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  {t('footer.platformCol')}
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  <li>
                    <Link
                      to="/submit-grievance"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.submitLink')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/overview"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.officerLink')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/intake"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.intakeLink')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/sla"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.slaLink')}
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h2
                  className="type-body-xs m-0 mb-3"
                  style={{
                    color: 'var(--color-ink)',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  {t('footer.responsibleCol')}
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  <li>
                    <a
                      href="#responsible-ai"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.oversightLink')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="#features"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.privacyLink')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="#responsible-ai"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      {t('footer.explainableLink')}
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Bottom Copyright & Privacy Bar */}
          <div
            className="mt-12 pt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderTop: '1px solid var(--color-hairline)' }}
          >
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
              {t('footer.copyright')}
            </p>
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
              {t('footer.privacyNotice')}
            </p>
          </div>
        </Container>
      </div>
    </footer>
  )
}
