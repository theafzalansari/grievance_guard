import { Link } from 'react-router-dom'
import { Container, Footer, Navbar } from '../components'
import { useLanguage } from '../contexts/LanguageContext'

export function NotFoundPage() {
  const { t } = useLanguage()
  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <Navbar />
      <main className="flex flex-1 items-center pt-28 pb-12">
        <Container>
          <section className="mx-auto max-w-lg rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8">
            <p className="mb-3 font-mono text-sm font-semibold text-[var(--color-primary)]">404</p>
            <h1 className="type-heading-xl" style={{ marginBottom: 'var(--space-xs)' }}>
              {t('errors.notFoundTitle')}
            </h1>
            <p
              className="type-body-md m-0"
              style={{ color: 'var(--color-muted)', marginBottom: 'var(--space-lg)' }}
            >
              {t('errors.notFoundDesc')}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/" className="btn-mainline-primary inline-flex min-h-10 items-center px-4 text-sm">
                {t('common.backToHome')}
              </Link>
              <Link to="/login" className="btn-mainline-secondary inline-flex min-h-10 items-center px-4 text-sm">
                {t('auth.allPortals')}
              </Link>
            </div>
          </section>
        </Container>
      </main>
      <Footer />
    </div>
  )
}
