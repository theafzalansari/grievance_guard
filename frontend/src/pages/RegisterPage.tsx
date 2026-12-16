import { AlertCircle, ArrowRight, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useAuth } from '../contexts/AuthContext'

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || null,
      })
      navigate('/citizen/overview', { replace: true })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.')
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
                <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <h1 className="type-heading-lg m-0">Citizen Registration</h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                Create your citizen account to submit, track, and receive updates on your grievances.
              </p>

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
                    Full Name
                  </span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Deshmukh"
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
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Email Address
                  </span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="citizen@example.com"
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
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Phone (Optional)
                  </span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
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
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Password (min 8 characters)
                  </span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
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
                  <span>{submitting ? 'Creating account…' : 'Create Citizen Account'}</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </form>

              <p className="type-body-xs m-0 mt-5 text-center" style={{ color: 'var(--color-muted)' }}>
                Already registered?{' '}
                <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                  Sign in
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
