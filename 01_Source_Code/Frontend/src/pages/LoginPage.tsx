import { AlertCircle, ArrowRight, Lock } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useAuth } from '../contexts/AuthContext'
import { getDefaultRouteForRole } from '../services/authService'

export function LoginPage() {
  const { login, sessionExpired } = useAuth()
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
      const user = await login({ email: email.trim(), password })
      const target = getDefaultRouteForRole(user.role)
      // Only honor `fromPath` if it belongs to the user's role workspace
      const canUseFrom =
        fromPath &&
        ((user.role === 'citizen' && fromPath.startsWith('/citizen')) ||
          (user.role === 'department_user' && fromPath.startsWith('/department')) ||
          ((user.role === 'officer' || user.role === 'admin') && fromPath.startsWith('/app')))
      navigate(canUseFrom ? fromPath : target, { replace: true })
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
                <Lock size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <h1 className="type-heading-lg m-0">Sign in to GrievanceGuard</h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                Access your Citizen, Department, Officer, or Administrator workspace.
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
                    Email Address
                  </span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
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
                      Password
                    </span>
                    <Link
                      to="/forgot-password"
                      className="type-body-xs"
                      style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                    >
                      Forgot password?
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
                  <span>{error && !submitting && 'Retry / '}{submitting ? 'Signing in…' : 'Sign In'}</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </form>

              <p className="type-body-xs m-0 mt-5 text-center" style={{ color: 'var(--color-muted)' }}>
                New citizen?{' '}
                <Link to="/register" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                  Create a citizen account
                </Link>
              </p>
            </Card>
          </div>
        </Container>
      </main>

      <Footer variant="compact" />
    </div>
  )
}
