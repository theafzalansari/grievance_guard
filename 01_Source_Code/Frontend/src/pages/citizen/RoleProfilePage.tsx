import { CheckCircle2, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, Card } from '../../components'
import { useAuth } from '../../contexts/AuthContext'
import { updateCurrentProfile } from '../../services/authService'

export function RoleProfilePage() {
  const { user, refreshUser } = useAuth()
  const [fullName, setFullName] = useState(user?.full_name ?? '')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSavedMsg(null)
    setError(null)
    try {
      await updateCurrentProfile({
        full_name: fullName.trim(),
        phone: phone.trim() || null,
      })
      await refreshUser()
      setSavedMsg('Profile updated.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card surface="canvas">
      <div className="flex items-center gap-2 mb-4">
        <User size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
        <h2 className="type-heading-sm m-0">Account Profile</h2>
      </div>

      <dl className="m-0 grid grid-cols-1 gap-3 pb-4 mb-4 sm:grid-cols-2" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
        <div>
          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>Email</dt>
          <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{user?.email}</dd>
        </div>
        <div>
          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>Verified Role</dt>
          <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{user?.role}</dd>
        </div>
        {user?.department_id && (
          <div className="sm:col-span-2">
            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>Assigned Department</dt>
            <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              {user.department_id} — {user.department_name}
            </dd>
          </div>
        )}
      </dl>

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 max-w-md">
        <label className="flex flex-col gap-1.5">
          <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Full Name</span>
          <input
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="px-3 type-body-sm"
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
          <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Phone</span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="px-3 type-body-sm"
            style={{
              minHeight: 'var(--target-min-height)',
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--color-hairline)',
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-ink)',
            }}
          />
        </label>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : error ? 'Retry' : 'Save Profile'}
          </Button>
          {savedMsg && (
            <span className="inline-flex items-center gap-1 type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              <CheckCircle2 size={14} /> {savedMsg}
            </span>
          )}
          {error && <span className="type-body-xs" style={{ color: 'var(--color-primary)' }}>{error}</span>}
        </div>
      </form>
    </Card>
  )
}
