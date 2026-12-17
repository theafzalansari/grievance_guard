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
      <main className="flex-1">
        <Container>
          <section style={{ paddingTop: 'var(--space-band)', paddingBottom: 'var(--space-band)' }}>
            <h1 className="type-heading-xl" style={{ marginBottom: 'var(--space-xs)' }}>
              {t('errors.notFoundTitle')}
            </h1>
            <p
              className="type-body-md m-0"
              style={{ color: 'var(--color-muted)', marginBottom: 'var(--space-lg)' }}
            >
              {t('errors.notFoundDesc')}
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <Link to="/" className="type-body-md">
                {t('common.backToHome')}
              </Link>
              <Link to="/login" className="type-body-md">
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
