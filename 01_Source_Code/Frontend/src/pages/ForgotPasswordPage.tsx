import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useLanguage } from '../contexts/LanguageContext'
import { requestPasswordReset } from '../services/authService'

export function ForgotPasswordPage() {
  const { t } = useLanguage()
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const cleaned = email.trim()
    if (!cleaned || !cleaned.includes('@')) {
      setError('Please enter a valid email address.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await requestPasswordReset(cleaned)
      setSubmittedMessage(res.message)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to process password reset request.')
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
                <Mail size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <h1 className="type-heading-lg m-0">{t('auth.forgotTitle')}</h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                {t('auth.forgotSubtitle')}
              </p>

              {submittedMessage ? (
                <div
                  role="status"
                  className="flex flex-col gap-4 p-4"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                    <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)' }}>
                      {submittedMessage}
                    </p>
                  </div>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 type-body-xs no-underline hover:no-underline"
                    style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                  >
                    <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                    {t('auth.backToSignIn')}
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 p-3 type-body-xs"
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

                  <Button type="submit" variant="primary" disabled={submitting} className="w-full mt-1">
                    <span>{error && !submitting && 'Retry / '}{submitting ? t('auth.sendingResetLink') : t('auth.sendResetLink')}</span>
                    <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </Button>

                  <p className="type-body-xs m-0 mt-2 text-center" style={{ color: 'var(--color-muted)' }}>
                    Remembered your password?{' '}
                    <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      Back to Sign In
                    </Link>
                  </p>
                </form>
              )}
            </Card>
          </div>
        </Container>
      </main>

      <Footer variant="compact" />
    </div>
  )
}
