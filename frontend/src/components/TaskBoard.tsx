import { useEffect, useState } from 'react'
import { apiGet, apiPost } from '../services/apiClient'

type Row = {
  key: string; owner: string; deadline: string; status: string; blocked_by: string[]
  history: { source: string; requested: string; assigned: string; at: string; loop: boolean }[]
}
type Plan = { revision: number; tasks: Row[] }
const control = 'border rounded px-2 py-1 text-sm disabled:opacity-50'
export function TaskBoard({ id, officer }: { id: string; officer: boolean }) {
  const path = '/api/v1/case-workflows/' + encodeURIComponent(id)
  const [plan, setPlan] = useState<Plan>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  async function run(payload?: Record<string, unknown>) {
    setBusy(true)
    setError('')
    try {
      setPlan(payload ? await apiPost<Plan, object>(path, { ...payload, revision: plan?.revision ?? 0 }) : await apiGet<Plan>(path))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh and retry')
    } finally { setBusy(false) }
  }
  return <section className="grid gap-3 type-body-sm">
    <div className="flex items-center justify-between">
      <strong>Department tasks</strong>
      <button type="button" className={control} disabled={busy} onClick={() => void run()}>{plan ? 'Refresh' : 'View tasks'}</button>
    </div>
    {error && <span role="alert">{error}</span>}
    {plan && !plan.tasks.length && (officer ? <>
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
      {t.history.map((h, i) => <small key={i}>{new Date(h.at).toLocaleString()} · {h.source} → {h.requested}{h.loop && ' · Loop stopped → ' + h.assigned}</small>)}
      {t.status === 'review' && <div role="alert">Unchanged hand-off loop · Senior officer review required
        {officer && <button className={control} type="button" disabled={busy} onClick={() => void run({ action: 'resume', key: t.key })}>Resume as admin</button>}
      </div>}
      {t.status === 'open' && <div className="flex gap-2 flex-wrap">
        <button className={control} type="button" disabled={busy} onClick={() => void run({ action: 'complete', key: t.key })}>Complete {t.key}</button>
        <input className={control} aria-label={'Transfer ' + t.key + ' to department'} placeholder="Department ID" maxLength={32} />
        <button className={control} type="button" disabled={busy} onClick={e => {
          const target = (e.currentTarget.previousElementSibling as HTMLInputElement).value.trim()
          if (target) void run({ action: 'transfer', key: t.key, target })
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
