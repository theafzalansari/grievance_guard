import { useEffect, useState } from 'react'
import { apiGet, apiPost } from '../services/apiClient'
import { useOptionalAuth } from '../contexts/AuthContext'
import { CommunityVerification } from './CommunityVerification'

type Row = {
  unlocks: string[]; still_waiting: string[]
  required?: boolean; key: string; owner: string; deadline: string; status: string; blocked_by: string[]
  history: { source: string; requested: string; assigned: string; at: string; loop: boolean }[]
}
type Plan = { revision: number; tasks: Row[] }
const control = 'border rounded px-2 py-1 text-sm disabled:opacity-50'
export function TaskBoard({ id, officer, onBlocked, readOnly = false }: {
  id: string; officer: boolean; readOnly?: boolean; onBlocked?: (blocked: boolean) => void
}) {
  const user = useOptionalAuth()?.user
  const scope = user?.role === 'admin' ? null : user?.department_id
  const path = '/api/v1/case-workflows/' + encodeURIComponent(id)
  const [plan, setPlan] = useState<Plan>()
  const [busy, setBusy] = useState(Boolean(onBlocked))
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const blockers = plan?.tasks.filter(task => task.required !== false && task.status !== 'done')
  const blocked = busy || Boolean(error) || !blockers || blockers.length > 0
  useEffect(() => { onBlocked?.(blocked) }, [blocked, onBlocked])
  useEffect(() => {
    if (!onBlocked) return
    const controller = new AbortController()
    apiGet<Plan>(path, controller.signal).then(result => {
      if (!Array.isArray(result?.tasks)) throw Error('Task list unavailable')
      if (!controller.signal.aborted) setPlan(result)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not verify linked tasks. Check before resolving.')
    }).finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [path, onBlocked])

  async function run(payload?: Record<string, unknown>) {
    setBusy(true)
    setError('')
    try {
      const next = payload ? await apiPost<Plan, object>(path, { ...payload, revision: plan?.revision ?? 0 }) : await apiGet<Plan>(path)
      const opened = next.tasks.filter(t => t.status === 'open' && plan?.tasks.some(p => p.key === t.key && p.status === 'blocked'))
      setNotice(payload?.action === 'complete' ? (opened.length ? 'Ready to start now · ' + opened.map(t => t.key).join(', ') : 'Task completed') : '')
      setPlan(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh and retry')
    } finally { setBusy(false) }
  }
  return <section className="grid gap-3 type-body-sm">
    <CommunityVerification id={id} staff />
    <div className="flex items-center justify-between">
      <strong>Department tasks</strong>
      <button type="button" className={control} disabled={busy} onClick={() => void run()}>{busy ? 'Checking tasks...' : error ? 'Retry' : plan ? 'Refresh' : 'View tasks'}</button>
    </div>
    {!!blockers?.length && <p className="font-medium">Resolution and closure blocked by {blockers.map(t => t.key + ' (' + t.owner + ')').join(', ')}.</p>}
    {error && <span role="alert">{error}</span>}
    {notice && <strong role="status" className="text-[var(--color-primary)]">{notice}</strong>}
    {plan && !plan.tasks.length && (officer && !readOnly ? <>
      <label>One task per line · name | department ID | hours from now | prerequisites separated by commas
        <textarea className="block border rounded w-full p-2" rows={4} value={draft} onChange={e => setDraft(e.target.value)}
          placeholder={'Pipe | D002 | 12\nLight | D005 | 12\nRoad | D001 | 24 | Pipe'} />
      </label>
      <div className="flex gap-2 flex-wrap">
        <button type="button" className={control} onClick={() => setDraft('Pipe | D002 | 12\nLight | D005 | 12\nRoad | D001 | 24 | Pipe')}>Use burst pipe template</button>
        <button type="button" className={control} disabled={busy || !draft.trim()} onClick={() => {
          const tasks = draft.trim().split('\n').map(line => {
            const [name, owner, hours, deps = ''] = line.split('|').map(v => v.trim())
            const h = Number(hours)
            return { name, owner, deadline: h > 0 && h <= 8760 ? new Date(Date.now() + h * 3600000).toISOString() : null,
              depends_on: deps.split(',').map(v => v.trim()).filter(Boolean) }
          })
          if (tasks.some(t => !t.name || !t.owner || !t.deadline)) return setError('Check names, department IDs and hours (1–8760).')
          void run({ action: 'create', tasks })
        }}>Create linked tasks</button>
      </div>
    </> : <span>No linked tasks</span>)}
    {plan?.tasks.map(t => <article key={t.key} className="rounded border p-3 grid gap-2">
      <strong>{t.key} · {t.owner} · {t.status.toUpperCase()}</strong>
      <span>Due {new Date(t.deadline).toLocaleString()}</span>
      {!!t.blocked_by.length && <span>Waiting for {t.blocked_by.join(', ')}</span>}
      {t.status === 'open' && <div className="grid gap-1 rounded-lg p-3 bg-[var(--color-surface-soft)]">
        <strong>Consequence of action</strong>
        {t.unlocks?.length ? t.unlocks.map(name => <span key={name}>
          Completing {t.key} unlocks <b>{name}</b> · {plan.tasks.find(row => row.key === name)?.owner}
        </span>) : <span>No other task will start immediately.</span>}
        {t.still_waiting?.map(name => <span key={name}>{name} will still need {plan.tasks.find(row => row.key === name)?.blocked_by.filter(k => k !== t.key).join(', ')}</span>)}
        {plan.tasks.filter(row => row.status !== 'done').length === 1 && <span>This completes the task plan. Resolution still needs review.</span>}
      </div>}
      {t.history.map((h, i) => <small key={i}>{new Date(h.at).toLocaleString()} · {h.source} → {h.requested}{h.loop && ' · Loop stopped → ' + h.assigned}</small>)}
      {t.status === 'review' && <div role="alert">Unchanged hand-off loop · Senior officer review required
        {!readOnly && user?.role === 'admin' && <button className={control} type="button" disabled={busy} onClick={() => void run({ action: 'resume', key: t.key })}>Resume as admin</button>}
      </div>}
      {!readOnly && t.status === 'open' && (!scope || scope === t.owner) && <div className="flex gap-2 flex-wrap">
        <button className={control} type="button" disabled={busy} onClick={() => void run({ action: 'complete', key: t.key })}>Complete {t.key}</button>
        <input className={control} aria-label={'Transfer ' + t.key + ' to department'} placeholder="Department ID" maxLength={32} />
        <button className={control} type="button" disabled={busy} onClick={e => {
          const target = (e.currentTarget.previousElementSibling as HTMLInputElement).value.trim()
          if (target) void run({ action: 'transfer', key: t.key, target })
          else setError('Enter a destination department ID.')
        }}>Transfer</button>
      </div>}
    </article>)}
  </section>
}

export function SeniorAlerts({ select }: { select: (id: string) => void }) {
  const [ids, setIds] = useState<string[]>()
  const [failed, setFailed] = useState(false)
  async function refresh() {
    try {
      setIds(await apiGet<string[]>('/api/v1/case-workflows/alerts/senior'))
      setFailed(false)
    } catch { setFailed(true) }
  }
  useEffect(() => { void refresh() }, [])
  return <section className="flex items-center gap-2 flex-wrap" aria-live="polite">
    <strong>Senior review · transfer loops</strong>
    <button type="button" className={control} onClick={refresh}>Refresh alerts</button>
    {failed ? 'Alerts unavailable' : ids?.length === 0 ? 'No open alerts' :
      ids?.map(id => <button className={control} type="button" key={id} onClick={() => select(id)}>{id}</button>)}
  </section>
}
