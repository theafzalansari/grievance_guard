import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, UserPlus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, Container, Footer, Navbar } from '../components'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import {
  initiateCitizenRegistration,
  resendCitizenRegistrationOtp,
} from '../services/authService'

export function RegisterPage() {
  const { verifyRegistrationOtp } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [stage, setStage] = useState<'details' | 'otp'>('details')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const handleInitiate = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    setInfoMessage(null)
    try {
      const res = await initiateCitizenRegistration({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || null,
      })
      setCooldown(res.resend_cooldown_seconds)
      setInfoMessage(res.message)
      setStage('otp')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to initiate registration.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await verifyRegistrationOtp({
        email: email.trim(),
        otp: otp.trim(),
      })
      setInfoMessage(t('otp.verifiedSuccess'))
      navigate('/citizen/overview', { replace: true })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to verify OTP.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async () => {
    if (cooldown > 0) return
    setSubmitting(true)
    setError(null)
    setInfoMessage(null)
    try {
      const res = await resendCitizenRegistrationOtp({ email: email.trim() })
      setCooldown(res.resend_cooldown_seconds)
      setInfoMessage(res.message)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to resend OTP.')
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
                {stage === 'details' ? (
                  <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                ) : (
                  <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                )}
                <h1 className="type-heading-lg m-0">
                  {stage === 'details' ? t('auth.registerTitle') : t('otp.title')}
                </h1>
              </div>
              <p className="type-body-sm m-0 mb-5" style={{ color: 'var(--color-muted)' }}>
                {stage === 'details' ? t('auth.registerSubtitle') : t('otp.subtitle')}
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

              {infoMessage && (
                <div
                  className="mb-4 flex items-start gap-2 p-3 type-body-xs"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                    color: 'var(--color-ink)',
                  }}
                >
                  <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: 'var(--color-primary)' }} />
                  <span>{infoMessage}</span>
                </div>
              )}

              {stage === 'details' ? (
                <form onSubmit={handleInitiate} className="flex flex-col gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      {t('auth.fullName')}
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
                      {t('auth.email')}
                    </span>
                    <input
                      type="email"
                      required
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
                      {t('auth.phone')}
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
                      {t('auth.password')}
                    </span>
                    <input
                      type="password"
                      required
                      minLength={8}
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

                  <Button type="submit" variant="primary" disabled={submitting}>
                    {error && !submitting && 'Retry / '}{submitting ? t('auth.creatingAccount') : t('auth.registerBtn')}
                    <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      {t('otp.codeLabel')}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder={t('otp.codePlaceholder')}
                      aria-label={t('otp.codeLabel')}
                      className="px-3.5 type-body-md tracking-widest"
                      style={{
                        minHeight: 'var(--target-min-height)',
                        borderRadius: 'var(--radius-xs)',
                        border: '1px solid var(--color-hairline)',
                        backgroundColor: 'var(--color-canvas)',
                        color: 'var(--color-ink)',
                      }}
                    />
                  </label>
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                    {t('otp.expiryNotice')}
                  </p>

                  <Button type="submit" variant="primary" disabled={submitting || otp.length !== 6}>
                    {error && !submitting && 'Retry / '}{submitting ? t('otp.verifyingBtn') : t('otp.verifyBtn')}
                    <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                  </Button>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={submitting || cooldown > 0}
                      onClick={() => void handleResend()}
                    >
                      {cooldown > 0 ? `${t('otp.resendCountdown')} ${cooldown}s` : t('otp.resendBtn')}
                    </Button>
                    <button
                      type="button"
                      onClick={() => {
                        setStage('details')
                        setOtp('')
                        setError(null)
                      }}
                      className="inline-flex items-center gap-1 type-body-xs cursor-pointer bg-transparent border-none"
                      style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                    >
                      <ArrowLeft size={13} aria-hidden="true" />
                      {t('otp.backToEdit')}
                    </button>
                  </div>
                </form>
              )}

              <div className="mt-5 pt-4 flex items-center justify-between gap-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  {t('auth.alreadyHaveAccount')}
                </span>
                <Link to="/citizen/login" className="type-body-xs no-underline" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                  {t('auth.signInBtn')}
                </Link>
              </div>
            </Card>
          </div>
        </Container>
      </main>

      <Footer />
    </div>
  )
}
