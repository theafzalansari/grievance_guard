import { useState } from 'react'
import { apiGet, apiPostFormData } from '../services/apiClient'

export function PolicyActivation() {
  const [message,setMessage] = useState('')
  const [busy,setBusy] = useState(false)
  return <details className="rounded-xl border p-4">
    <summary>Live policy updates</summary>
    <p>Choose the directory, category master, fields and local rules CSVs from one version. Exclude policy_cases.csv.</p>
    <form className="flex flex-wrap gap-4" onSubmit={async event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const version = form.get('version')
      form.delete('version')
      if (form.getAll('files').length !== 4) return setMessage('Choose exactly four files.')
      if (!window.confirm('Activate '+version+' and update open cases?')) return
      setBusy(true)
      try {
        const result = await apiPostFormData<{changed:boolean;version:string}>('/api/v1/live-policy/'+version+'/activate',form)
        setMessage(result.version+(result.changed?' activated. Refresh open case views.':' already active.'))
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Check the active version before retrying.') }
      finally { setBusy(false) }
    }}>
      <select aria-label="Policy version" name="version"><option>V2</option><option>V3</option><option>V4</option></select>
      <input aria-label="Configuration CSVs" type="file" name="files" accept=".csv" required multiple />
      <button disabled={busy}>Activate policy</button>
      <button type="button" disabled={busy} onClick={async () => {
        try {
          const info = await apiGet<{active:string;history:{version:string}[]}>('/api/v1/live-policy/versions')
          setMessage('Active '+info.active+' · History '+['V1',...info.history.map(x=>x.version)].join(' → '))
        } catch { setMessage('Version history unavailable.') }
      }}>Check history</button>
    </form>
    <p role="status">{message}</p>
  </details>
}
