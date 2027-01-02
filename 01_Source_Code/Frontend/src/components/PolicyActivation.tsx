import { useState } from 'react'
import { apiGet, apiPostFormData } from '../services/apiClient'

type Preview = {
  active: string
  changed: boolean
  count: number
  missing: string[]
  samples: { submitted: string; days: number; due: string; department: string; missing: string[] }[]
}

export function PolicyActivation() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Preview>()
  const [failed, setFailed] = useState(false)

  async function history() {
    setBusy(true)
    try {
      const info = await apiGet<{ active: string; history: { version: string }[] }>('/api/v1/live-policy/versions')
      setMessage('Active ' + info.active + ' / History ' + ['V1', ...info.history.map(x => x.version)].join(' > '))
      if (preview && preview.active !== info.active) setPreview(undefined)
    } catch { setMessage('Version history unavailable.') }
    finally { setBusy(false) }
  }

  return <details className="rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">Live policy updates</summary>
    <p>Choose the directory, category master, fields and local rules CSVs from one version. Exclude policy_cases.csv.</p>
    <p>Preview leaves the active policy unchanged. Deadlines use the original submission date plus the new SLA. Only missing required fields are requested. Reapplying an identical version adds no history.</p>
    <form className="my-3 flex flex-wrap gap-4" onChange={() => {
      setPreview(undefined)
      setFailed(false)
      setMessage('')
    }} onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const form = new FormData(event.currentTarget)
      const version = form.get('version')
      form.delete('version')
      if (form.getAll('files').length !== 4) return setMessage('Choose exactly four files.')
      if (preview && !window.confirm('Activate ' + version + ' and update open cases?')) return
      setBusy(true)
      setFailed(false)
      setMessage(preview ? 'Activating...' : 'Validating...')
      const path = '/api/v1/live-policy/' + version
      try {
        if (!preview) {
          const result = await apiPostFormData<Preview>(path + '/preview', form)
          setPreview(result)
          setMessage(result.changed ? 'Valid update. Active policy remains ' + result.active + '.' : 'Identical version already active. No changes needed.')
        } else {
          const result = await apiPostFormData<{ changed: boolean; version: string }>(path + '/activate', form)
          setPreview(undefined)
          setMessage(result.version + (result.changed ? ' activated. Refresh open case views.' : ' already active.'))
        }
      } catch (error) {
        setPreview(undefined)
        setFailed(true)
        setMessage((preview ? 'Activation unconfirmed. Check history and preview again. ' : 'Preview failed. Active rules unchanged. ') +
          (error instanceof Error ? error.message : 'Check the files and try again.'))
      } finally { setBusy(false) }
    }}>
      <select disabled={busy} aria-label="Policy version" name="version"><option>V2</option><option>V3</option><option>V4</option></select>
      <input disabled={busy} aria-label="Configuration CSVs" type="file" name="files" accept=".csv" required multiple />
      <button className="btn-mainline-primary px-3" disabled={busy || preview?.changed === false}>
        {preview ? 'Activate policy' : failed ? 'Retry' : 'Preview policy'}
      </button>
      <button type="button" disabled={busy} onClick={history}>{message.startsWith('Version history unavailable') ? 'Retry history' : 'Check history'}</button>
    </form>
    <p role="status">{message}</p>
    {preview && <div className="mt-3 space-y-2">
      <strong>{preview.count} open cases. Missing required fields across cases: {preview.missing.join(', ') || 'none'}.</strong>
      <p>Deadline examples (up to ten open cases)</p>
      {preview.samples.map((row, i) => <p key={i} className="tabular-nums">
        {row.department} / {row.submitted} + {row.days} days = {row.due} / Missing: {row.missing.join(', ') || 'none'}
      </p>)}
    </div>}
  </details>
}
