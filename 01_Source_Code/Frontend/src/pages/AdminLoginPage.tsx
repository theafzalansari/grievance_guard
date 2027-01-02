import { AlertCircle, ArrowRight, Lock, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'

export function AdminLoginPage() {
  const { login, logout, sessionExpired } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fromPath = (location.state as { from?: string } | null)?.from

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const user = await login({ email: email.trim(), password, portal: 'admin' })
      if (user.role !== 'admin') {
        await logout()
        setError('Administrator Portal is restricted to authorized system administrators.')
        return
      }
      const target = fromPath && fromPath.startsWith('/app') ? fromPath : '/app/overview'
      navigate(target, { replace: true })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: 'var(--color-canvas)' }}>
      <Navbar />

      <main className="flex-1 flex items-center" style={{ paddingTop: '112px', paddingBottom: 'var(--space-band)' }}>
        <Container>
          <div className="mx-auto max-w-md">
            <Card surface="surface">
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 mb-4 type-body-xs"
                style={{
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-ink)',
                  fontWeight: 600,
                }}
              >
                <ShieldCheck size={13} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <span>{t('auth.adminRestrictedBadge')}</span>
              </div>

              <div className="flex items-center gap-2 mb-2">
                <Lock size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-ink)' }} />
                <h1 className="type-heading-lg m-0">{t('auth.adminLoginTitle')}</h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                {t('auth.adminLoginSubtitle')}
              </p>

              {sessionExpired && (
                <div
                  role="status"
                  className="mb-4 p-3 type-body-xs"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                    color: 'var(--color-ink)',
                  }}
                >
                  {t('auth.sessionExpired')}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 p-3 type-body-xs"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                    color: 'var(--color-primary)',
                    fontWeight: 600,
                  }}
                >
                  <AlertCircle size={15} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    {t('auth.email')}
                  </span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@grievanceguard.gov"
                    className="px-3.5 type-body-md"
                    style={{
                      minHeight: 'var(--target-min-height)',
                      borderRadius: 'var(--radius-xs)',
                      border: '1px solid var(--color-hairline)',
                      backgroundColor: 'var(--color-canvas)',
                      color: 'var(--color-ink)',
                    }}
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      {t('auth.password')}
                    </span>
                    <Link to="/forgot-password" className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      {t('auth.forgotPassword')}
                    </Link>
                  </div>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="px-3.5 type-body-md"
                    style={{
                      minHeight: 'var(--target-min-height)',
                      borderRadius: 'var(--radius-xs)',
                      border: '1px solid var(--color-hairline)',
                      backgroundColor: 'var(--color-canvas)',
                      color: 'var(--color-ink)',
                    }}
                  />
                </label>

                <Button type="submit" variant="primary" disabled={submitting} className="w-full mt-1">
                  <span>{error && !submitting && 'Retry / '}{submitting ? t('auth.signingIn') : t('auth.signInBtn')}</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </form>

              <div className="mt-5 flex flex-col gap-2 text-center type-body-xs" style={{ color: 'var(--color-muted)' }}>
                <p className="m-0">{t('auth.noAdminReg')}</p>
                <p className="m-0">
                  <Link to="/staff/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {t('auth.switchToStaff')}
                  </Link>
                </p>
                <p className="m-0">
                  <Link to="/login" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    {t('auth.allPortals')}
                  </Link>
                </p>
              </div>
            </Card>
          </div>
        </Container>
      </main>

      <Footer variant="compact" />
    </div>
  )
}
