import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Container } from './Container'

export function Navbar() {
  return (
    <header
      style={{
        backgroundColor: 'var(--color-canvas)',
        borderBottom: '1px solid var(--color-hairline)',
      }}
    >
      <Container>
        <nav
          aria-label="Primary"
          className="flex items-center justify-between"
          style={{ minHeight: 'var(--space-band)' }}
        >
          <Link
            to="/"
            className="inline-flex items-center gap-2 no-underline hover:no-underline"
            style={{
              minHeight: 'var(--target-min-height)',
              color: 'var(--color-ink)',
            }}
          >
            <ShieldCheck size={20} strokeWidth={1.75} aria-hidden="true" />
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'var(--text-heading-sm-size)',
                fontWeight: 600,
                letterSpacing: 'var(--text-heading-sm-ls)',
              }}
            >
              GrievanceGuard
            </span>
          </Link>

          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="inline-flex items-center type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                color: 'var(--color-body)',
              }}
            >
              Overview
            </Link>
          </div>
        </nav>
      </Container>
    </header>
  )
}
