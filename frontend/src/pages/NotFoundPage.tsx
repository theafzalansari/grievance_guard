import { Link } from 'react-router-dom'
import { Container } from '../components'

export function NotFoundPage() {
  return (
    <Container>
      <section style={{ paddingTop: 'var(--space-section)' }}>
        <h1 className="type-heading-xl" style={{ marginBottom: 'var(--space-xs)' }}>
          Page not found
        </h1>
        <p className="type-body-md m-0" style={{ color: 'var(--color-muted)', marginBottom: 'var(--space-md)' }}>
          The requested route does not exist in this workspace.
        </p>
        <Link to="/" className="type-body-md">
          Return to GrievanceGuard overview
        </Link>
      </section>
    </Container>
  )
}
