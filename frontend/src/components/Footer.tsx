import { Container } from './Container'

export function Footer() {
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
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
            GrievanceGuard — Multilingual AI Grievance Redressal Foundation
          </p>
          <p className="type-body-xs m-0" style={{ color: 'var(--color-faint)' }}>
            Marathi · Hindi · English
          </p>
        </div>
      </Container>
    </footer>
  )
}
