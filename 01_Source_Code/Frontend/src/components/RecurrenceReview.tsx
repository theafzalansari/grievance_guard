import { useState } from 'react'
import { apiGet } from '../services/apiClient'
import { RecurrenceEvidencePanel } from './extensions/RecurrenceEvidencePanel'

type Report = { grievance_id: string; submitted: string }
type Finding = {
  area: string; locality: string | null; subcategory: string
  report_count: number; distinct_incident_count: number
  classification: 'recurring' | 'single_incident' | 'uncertain'
  episodes: { incident_id: string | null; follows_repair: string | null; reports: Report[] }[]
  related_road_reports: Report[]; uncertainty: string[]; hypothesis: string | null; recommendation: string
}
type Review = { findings: Finding[]; truncated: boolean }
export function RecurrenceReview() {
  const [data, setData] = useState<Review>()
  const [message, setMessage] = useState('')
  const today = new Date().toISOString().slice(0,10)
  return <section className="p-6 space-y-4">
    <h2 className="type-heading-lg">Recurring incidents</h2>
    <p>A same-incident cluster groups reports of one event. Separate incidents after a repair may indicate recurrence. Check the dates, locality and uncertainty before scheduling a preventive inspection.</p>
    <form className="flex flex-wrap gap-4" onSubmit={async e => {
      e.preventDefault()
      const params = new URLSearchParams()
      new FormData(e.currentTarget).forEach((v,k) => params.set(k,String(v)))
      setData(undefined)
      setMessage('Loading…')
      try {
        const review = await apiGet<Review>('/api/v1/recurrence/hotspots?' + params)
        setData(review)
        setMessage(review.truncated ? 'Partial results. Narrow the date range.' : review.findings.length ? '' : 'No matching incidents.')
      } catch { setMessage('Review unavailable. Check staff access and date range.') }
    }}>
      <label>Taluka <input required name="taluka" defaultValue="Nanded" /></label>
      <label>From <input required type="date" name="from_date" defaultValue={new Date(Date.now()-365*86400000).toISOString().slice(0,10)} /></label>
      <label>Through <input required type="date" max={today} defaultValue={today} name="through_date" /></label>
      <button disabled={message==='Loading…'}>{message.startsWith('Review unavailable') ? 'Retry' : 'Review incidents'}</button>
    </form>
    <p role="status">{message}</p>
    {data?.findings.map((f,i) => <div key={i}>
      <h3>{f.subcategory} · {f.locality ?? f.area}</h3>
      <p>Reports: {f.report_count} · Distinct incidents: {f.distinct_incident_count} · {
        f.classification === 'recurring' ? 'Possible recurrence after repair' :
          f.classification === 'single_incident' ? 'One likely incident' : 'Uncertain'
      }</p>
      <p>{f.hypothesis} {f.recommendation}</p>
      {f.related_road_reports.map(r => <p key={r.grievance_id}>Related road report {r.grievance_id} · {r.submitted}</p>)}
      <RecurrenceEvidencePanel grievance_id={f.episodes[0]?.reports[0]?.grievance_id ?? ''}
        items={f.episodes.flatMap(ep => ep.reports.map(r => ({
          case_id:r.grievance_id, incident_id:ep.incident_id, locality:f.locality ?? f.area,
          reported_date:r.submitted, prior_resolution_date:ep.follows_repair,
          classification:ep.follows_repair ? 'post_repair_recurrence' as const :
            ep.reports.length>1 && ep.incident_id ? 'same_incident_duplicate' as const : 'uncertain' as const,
          summary_redacted:f.subcategory, uncertainties:f.uncertainty, proposed_inspection:f.recommendation
        })))}/>
    </div>)}
  </section>
}
