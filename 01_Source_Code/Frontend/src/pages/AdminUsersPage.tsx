import { ThemedSelect } from '../components/ThemedSelect'
import { AlertCircle, CheckCircle2, RefreshCw, Shield, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Card } from '../components'
import { useReferenceData } from '../hooks/useReferenceData'
import {
  createAdminUser,
  fetchAdminUsers,
  updateAdminUser,
  type AdminUserListResponse,
  type UserProfile,
  type UserRole,
} from '../services/authService'

const ROLES: readonly UserRole[] = ['officer', 'department_user', 'admin', 'citizen']

export function AdminUsersPage() {
  const referenceData = useReferenceData()
  const [usersData, setUsersData] = useState<AdminUserListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  // Provisioning form state
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('department_user')
  const [departmentId, setDepartmentId] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminUsers({ page: 1, page_size: 50 }, controller.signal)
      .then((res) => {
        setUsersData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load user accounts')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [refreshTick])

  const handleProvision = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    setBanner(null)
    try {
      const created = await createAdminUser({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        role,
        department_id: role === 'department_user' ? departmentId || null : null,
      })
      setBanner(`Provisioned ${created.role} account for ${created.email} (${created.user_id}).`)
      setFullName('')
      setEmail('')
      setPassword('')
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to provision user account')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleActive = async (target: UserProfile) => {
    setError(null)
    setBanner(null)
    try {
      const updated = await updateAdminUser(target.user_id, { is_active: !target.is_active })
      setBanner(`${updated.email} is now ${updated.is_active ? 'active' : 'inactive'}.`)
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update user status')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="type-heading-sm">User &amp; Department Account Administration</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            Provision officer and department accounts, assign authoritative departments, and manage
            account activation. All actions are recorded in the audit trail.
          </p>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {banner && (
        <Card surface="canvas">
          <div className="flex items-center gap-2 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{banner}</span>
          </div>
        </Card>
      )}

      {error && (
        <Card surface="canvas">
          <div className="flex items-center gap-2 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{error} <button type="button" className="underline" onClick={refresh}>Retry</button></span>
          </div>
        </Card>
      )}

      <Card surface="canvas">
        <div className="flex items-center gap-2 mb-4">
          <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h3 className="type-heading-sm">Provision New Account</h3>
        </div>
        <form onSubmit={handleProvision} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
              placeholder="Officer / Staff Name"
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
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Email
            </span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@grievanceguard.gov"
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
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Initial Password
            </span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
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
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Role
            </span>
            <ThemedSelect
              aria-label="Account Role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </ThemedSelect>
          </label>

          {role === 'department_user' && (
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Department
              </span>
              <ThemedSelect
                aria-label="Department"
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="">Select department…</option>
                {referenceData.departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_id} — {d.department_name}
                  </option>
                ))}
              </ThemedSelect>
            </label>
          )}

          <div className="flex items-end">
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Provisioning…' : 'Provision Account'}
            </Button>
          </div>
        </form>
      </Card>

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center gap-2">
            <Shield size={16} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h3 className="type-heading-sm">Platform Accounts</h3>
          </div>
          {usersData && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {usersData.total} accounts
            </span>
          )}
        </div>

        {loading ? (
          <p className="gg-state" data-state="loading" role="status">Loading accounts…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                  <th className="type-body-xs px-6 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>User</th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Role</th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Department</th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Status</th>
                  <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {usersData?.items.map((u) => (
                  <tr key={u.user_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                    <td className="px-6 py-3.5">
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{u.full_name}</p>
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{u.email}</p>
                    </td>
                    <td className="px-4 py-3.5 type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{u.role}</td>
                    <td className="px-4 py-3.5 type-body-xs" style={{ color: 'var(--color-muted)' }}>{u.department_name || u.department_id || '—'}</td>
                    <td className="px-4 py-3.5 type-body-xs" style={{ color: u.is_active ? 'var(--color-primary)' : 'var(--color-muted)', fontWeight: 600 }}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Button variant="secondary" onClick={() => handleToggleActive(u)}>
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
