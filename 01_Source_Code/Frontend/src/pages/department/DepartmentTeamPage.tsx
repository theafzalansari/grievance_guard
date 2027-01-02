import { RecordIdentity } from '../../components/RecordIdentity'
import { StatusBadge } from '../../components/StatusBadge'
import { Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components'
import type { UserProfile } from '../../services/authService'
import { fetchDepartmentTeam } from '../../services/roleWorkspaceService'

export function DepartmentTeamPage() {
  const [members, setMembers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)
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
  }, [attempt])

  return (
    <Card surface="canvas">
      <div className="flex items-center gap-2 mb-4">
        <Users size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
        <h2 className="type-heading-sm m-0">Department Team Members</h2>
      </div>

      {loading ? (
        <p className="gg-state" data-state="loading" role="status">Loading team…</p>
      ) : error ? (
        <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={() => { setLoading(true); setError(null); setAttempt(n => n + 1) }}>Retry</button></p>
      ) : members.length === 0 ? (
        <p className="gg-state" data-state="empty">No team members provisioned yet.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-[var(--color-hairline)] p-0">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <RecordIdentity kind="person" title={m.full_name} meta={m.email} />
              <StatusBadge status={m.is_active ? 'active' : 'inactive'} showIcon={false} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
