import { AlertCircle, ArrowRight, Building2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { getDefaultRouteForRole } from '../services/authService'

export function StaffLoginPage() {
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
      const user = await login({ email: email.trim(), password, portal: 'staff' })
      if (user.role === 'citizen') {
        await logout()
        setError('Citizen accounts must sign in through the Citizen Portal.')
        return
      }
      if (user.role === 'admin') {
        await logout()
        setError('Administrator accounts must sign in through the Administrator Portal.')
        return
      }
      const defaultTarget = getDefaultRouteForRole(user.role)
      const canUseFrom =
        fromPath &&
        ((user.role === 'department_user' && fromPath.startsWith('/department')) ||
          (user.role === 'officer' && fromPath.startsWith('/app')))
      navigate(canUseFrom ? fromPath : defaultTarget, { replace: true })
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
            <Card surface="canvas">
              <div className="flex items-center gap-2 mb-2">
                <Building2 size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <h1 className="type-heading-lg m-0">{t('auth.staffLoginTitle')}</h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                {t('auth.staffLoginSubtitle')}
              </p>

              {sessionExpired && (
                <div
                  role="status"
                  className="mb-4 p-3 type-body-xs"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                    color: 'var(--color-ink)',
                  }}
                >
                  Your session has expired. Please sign in again.
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 p-3 type-body-xs"
                  style={{
                    backgroundColor: 'var(--color-surface)',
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
                    placeholder="staff@grievanceguard.gov"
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
                <p className="m-0">{t('auth.noStaffReg')}</p>
                <p className="m-0">
                  <Link to="/admin/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {t('auth.switchToAdmin')}
                  </Link>
                </p>
                <p className="m-0">
                  <Link to="/citizen/login" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    {t('auth.switchToCitizen')}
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
