import { ArrowRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from './Button'
import { Container } from './Container'

interface FooterProps {
  variant?: 'landing' | 'compact'
}

export function Footer({ variant = 'landing' }: FooterProps) {
  const navigate = useNavigate()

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
              <img src="/images/grievanceguard-icon.svg" alt="" width={18} height={18} />
              <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                © 2026 GrievanceGuard · Multilingual AI Civic Grievance Redressal
              </span>
            </div>
            <Link
              to="/"
              className="type-body-xs no-underline hover:underline"
              style={{ color: 'var(--color-muted)' }}
            >
              Public Overview
            </Link>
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
                className="inline-flex items-center no-underline hover:no-underline"
                style={{ minHeight: 'var(--target-min-height)' }}
              >
                <img
                  src="/images/grievanceguard-logo.svg"
                  alt="GrievanceGuard"
                  height={32}
                  style={{ height: '32px', width: 'auto' }}
                />
              </Link>

              <p
                className="type-body-sm m-0"
                style={{ color: 'var(--color-body)', maxWidth: '380px' }}
              >
                Multilingual AI civic grievance redressal in Marathi, Hindi, and English.
                Built with deterministic policy rules and human officer oversight.
              </p>

              <div className="pt-1">
                <Button variant="primary" onClick={() => navigate('/app/overview')}>
                  <span>Explore Platform</span>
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
                  Product
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  <li>
                    <a
                      href="#overview"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Overview
                    </a>
                  </li>
                  <li>
                    <a
                      href="#how-it-works"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      How It Works
                    </a>
                  </li>
                  <li>
                    <a
                      href="#features"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Features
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
                  Platform
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  <li>
                    <Link
                      to="/submit-grievance"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Submit a Grievance
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/overview"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Officer Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/intake"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Citizen Intake
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/app/sla"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      SLA Monitoring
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
                  Responsible AI
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  <li>
                    <a
                      href="#responsible-ai"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Human Oversight
                    </a>
                  </li>
                  <li>
                    <a
                      href="#features"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Privacy by Design
                    </a>
                  </li>
                  <li>
                    <a
                      href="#responsible-ai"
                      className="type-body-sm no-underline hover:underline"
                      style={{ color: 'var(--color-body)' }}
                    >
                      Explainable Decisions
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
              © 2026 GrievanceGuard. All rights reserved.
            </p>
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
              Privacy by Design · Citizen identifiers separated from operational records
            </p>
          </div>
        </Container>
      </div>
    </footer>
  )
}
