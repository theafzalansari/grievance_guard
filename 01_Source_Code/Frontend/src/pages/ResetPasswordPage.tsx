import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { confirmPasswordReset } from '../services/authService'

function evaluateStrength(password: string): { valid: boolean; label: string } {
  if (!password) return { valid: false, label: 'Enter at least 8 characters with a letter and a number.' }
  const hasMinLen = password.length >= 8
  const hasLetter = /[A-Za-z]/.test(password)
  const hasDigit = /\d/.test(password)
  if (!hasMinLen || !hasLetter || !hasDigit) {
    return { valid: false, label: 'Requires at least 8 characters, including a letter and a number.' }
  }
  if (password.length >= 12) return { valid: true, label: 'Strong password' }
  return { valid: true, label: 'Meets minimum requirements' }
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = (searchParams.get('token') ?? '').trim()

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const strength = useMemo(() => evaluateStrength(newPassword), [newPassword])
  const tokenMissing = token.length < 16

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (tokenMissing) {
      setError('This password reset link is invalid or incomplete.')
      return
    }
    if (!strength.valid) {
      setError(strength.label)
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const res = await confirmPasswordReset(token, newPassword)
      setSuccessMessage(res.message)
      setNewPassword('')
      setConfirmPassword('')
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'This password reset link is invalid or has expired.',
      )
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
                <KeyRound size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <h1 className="type-heading-lg m-0">Reset Password</h1>
              </div>

              {tokenMissing ? (
                <div className="flex flex-col gap-4 mt-3">
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 type-body-sm"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: 'var(--radius-xs)',
                      color: 'var(--color-primary)',
                      fontWeight: 600,
                    }}
                  >
                    <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
                    <span>This password reset link is invalid or missing a recovery token.</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <Link to="/forgot-password" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      Request a new reset link
                    </Link>
                    <Link to="/login" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Back to Sign In
                    </Link>
                  </div>
                </div>
              ) : successMessage ? (
                <div
                  role="status"
                  className="mt-3 flex flex-col gap-4 p-4"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                    <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)' }}>
                      {successMessage}
                    </p>
                  </div>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 type-body-xs no-underline hover:no-underline"
                    style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                  >
                    <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                    Sign in with new password
                  </Link>
                </div>
              ) : (
                <>
                  <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                    Choose a new password for your GrievanceGuard account. All previous active
                    sessions will be signed out.
                  </p>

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
                        New Password
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type={showNew ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Min 8 chars, letter & number"
                          className="w-full px-3.5 pr-11 type-body-md"
                          style={{
                            minHeight: 'var(--target-min-height)',
                            borderRadius: 'var(--radius-xs)',
                            border: '1px solid var(--color-hairline)',
                            backgroundColor: 'var(--color-canvas)',
                            color: 'var(--color-ink)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNew((v) => !v)}
                          aria-label={showNew ? 'Hide new password' : 'Show new password'}
                          className="absolute right-2.5 p-1.5 cursor-pointer"
                          style={{ backgroundColor: 'transparent', border: 'none', color: 'var(--color-muted)' }}
                        >
                          {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <span
                        className="type-body-xs"
                        style={{ color: strength.valid ? 'var(--color-primary)' : 'var(--color-muted)' }}
                      >
                        {strength.label}
                      </span>
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        Confirm New Password
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type={showConfirm ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full px-3.5 pr-11 type-body-md"
                          style={{
                            minHeight: 'var(--target-min-height)',
                            borderRadius: 'var(--radius-xs)',
                            border: '1px solid var(--color-hairline)',
                            backgroundColor: 'var(--color-canvas)',
                            color: 'var(--color-ink)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm((v) => !v)}
                          aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-2.5 p-1.5 cursor-pointer"
                          style={{ backgroundColor: 'transparent', border: 'none', color: 'var(--color-muted)' }}
                        >
                          {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </label>

                    <Button type="submit" variant="primary" disabled={submitting} className="w-full mt-1">
                      <span>{error && !submitting && 'Retry / '}{submitting ? 'Resetting Password…' : 'Reset Password'}</span>
                      <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    </Button>

                    <p className="type-body-xs m-0 mt-2 text-center" style={{ color: 'var(--color-muted)' }}>
                      <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                        Back to Sign In
                      </Link>
                    </p>
                  </form>
                </>
              )}
            </Card>
          </div>
        </Container>
      </main>

      <Footer variant="compact" />
    </div>
  )
}
