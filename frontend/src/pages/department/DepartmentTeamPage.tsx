import { Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components'
import type { UserProfile } from '../../services/authService'
import { fetchDepartmentTeam } from '../../services/roleWorkspaceService'

export function DepartmentTeamPage() {
  const [members, setMembers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentTeam(controller.signal)
      .then((res) => {
        setMembers(res.members)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department team')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  return (
    <Card surface="canvas">
      <div className="flex items-center gap-2 mb-4">
        <Users size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
        <h2 className="type-heading-sm m-0">Department Team Members</h2>
      </div>

      {loading ? (
        <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>Loading team…</p>
      ) : error ? (
        <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{error}</p>
      ) : members.length === 0 ? (
        <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>No team members provisioned yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {members.map((m) => (
            <li
              key={m.user_id}
              className="flex items-center justify-between gap-3 p-3"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <div>
                <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{m.full_name}</p>
                <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>{m.email}</p>
              </div>
              <span className="type-body-xs" style={{ color: m.is_active ? 'var(--color-primary)' : 'var(--color-muted)', fontWeight: 600 }}>
                {m.is_active ? 'Active' : 'Inactive'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
