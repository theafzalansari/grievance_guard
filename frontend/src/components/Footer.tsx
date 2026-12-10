import { Link } from 'react-router-dom'
import { Container } from './Container'

export function Footer() {
  return (
    <footer
      style={{
        backgroundColor: 'var(--color-surface)',
        borderTop: '1px solid var(--color-hairline)',
        paddingTop: 'var(--space-xxl)',
        paddingBottom: 'var(--space-xxl)',
      }}
    >
      <Container>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <img
                src="/images/grievanceguard-icon.svg"
                alt=""
                width={20}
                height={20}
              />
              <span
                className="type-body-sm"
                style={{ color: 'var(--color-ink)', fontWeight: 600 }}
              >
                GrievanceGuard
              </span>
            </div>
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
              Multilingual AI Civic Grievance Redressal Platform · Marathi · Hindi · English
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <Link
              to="/"
              className="type-body-xs no-underline hover:underline"
              style={{ color: 'var(--color-muted)' }}
            >
              Public Overview
            </Link>
            <Link
              to="/app/overview"
              className="type-body-xs no-underline hover:underline"
              style={{ color: 'var(--color-muted)' }}
            >
              Officer Workspace
            </Link>
            <Link
              to="/app/settings"
              className="type-body-xs no-underline hover:underline"
              style={{ color: 'var(--color-muted)' }}
            >
              System Health
            </Link>
          </div>
        </div>
      </Container>
    </footer>
  )
}
