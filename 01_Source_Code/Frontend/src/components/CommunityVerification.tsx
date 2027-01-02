import { useState } from 'react'
import { apiGet, apiPost } from '../services/apiClient'

type Result = 'fixed' | 'persists'
type Summary = { available: false } | {
  available: true; round_id: string; proposed_at: string
  fixed: number; persists: number; can_vote: boolean; mine: Result | null
}
const button = 'min-h-10 border rounded-lg px-3 py-1 disabled:opacity-50 hover:bg-[var(--color-surface-soft)]'

export function CommunityVerification({ id, staff = false }: { id: string; staff?: boolean }) {
  const [summary, setSummary] = useState<Summary>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = '/api/v1/' + (staff ? 'case-workflows/' : 'citizen/grievances/') + encodeURIComponent(id) + '/community'
  async function check(result?: Result) {
    setBusy(true)
    setError('')
    try {
      setSummary(result && summary?.available
        ? await apiPost<Summary, object>(path, { result, round_id: summary.round_id })
        : await apiGet<Summary>(path))
    } catch (e) {
      setSummary(undefined)
      setError(e instanceof Error ? e.message : 'Could not check this incident.')
    } finally { setBusy(false) }
  }
  return <section aria-label="Community verification" className="grid gap-3 rounded-xl border border-[var(--color-hairline)] p-4 type-body-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>Community verification</strong>
      <button className={button} type="button" disabled={busy} onClick={() => void check()}>
        {busy ? 'Checking…' : error ? 'Retry' : summary ? 'Refresh observations' : 'Check incident'}
      </button>
    </div>
    {error && <span role="alert">{error}</span>}
    {summary && !summary.available && <span>Verification needs a pending fix and another eligible reporter on the same active incident.</span>}
    {summary?.available && <>
      <span>Latest proposed fix for this incident · {new Date(summary.proposed_at).toLocaleString()}</span>
      <div role="status" className="flex flex-wrap gap-3 rounded-lg bg-[var(--color-surface-soft)] p-3">
        <b>{summary.fixed} confirmed fixed</b><b>{summary.persists} still seeing the issue</b>
      </div>
      {!!summary.persists && <strong>Reports of an unresolved issue need review.</strong>}
      {!staff && summary.can_vote && <>
        <span>What did you personally observe at the site? You can respond once per proposed fix.</span>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} type="button" className={button} onClick={() => void check('fixed')}>I saw the fix</button>
          <button disabled={busy} type="button" className={button} onClick={() => void check('persists')}>Issue still exists</button>
        </div>
      </>}
      {summary.mine && <strong>Your observation was recorded.</strong>}
      <small>Observations are advisory. They cannot close a case or replace the reporter’s decision.</small>
    </>}
  </section>
}
