import { Link } from 'react-router-dom'
import { Container, Footer, Navbar } from '../components'

export function NotFoundPage() {
  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <Navbar />
      <main className="flex-1">
        <Container>
          <section style={{ paddingTop: 'var(--space-band)', paddingBottom: 'var(--space-band)' }}>
            <h1 className="type-heading-xl" style={{ marginBottom: 'var(--space-xs)' }}>
              Page not found
            </h1>
            <p
              className="type-body-md m-0"
              style={{ color: 'var(--color-muted)', marginBottom: 'var(--space-lg)' }}
            >
              The requested route does not exist in GrievanceGuard.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <Link to="/" className="type-body-md">
                Return to Public Home
              </Link>
              <Link to="/app/overview" className="type-body-md">
                Open Officer Workspace
              </Link>
            </div>
          </section>
        </Container>
      </main>
      <Footer />
    </div>
  )
}
