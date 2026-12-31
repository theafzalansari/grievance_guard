import { useEffect, useState } from 'react'
import { useContinuity } from './store'

export function PendingStatus() {
  const { pending } = useContinuity()
  return pending ? <p role="status">Submission pending. Keep this report on this device until the server confirms it.</p> : null
}

export function SlaStatus({ due_date, risk_classification, stage, notification, humanAttention }: {
  due_date: string | null
  risk_classification?: string
  stage?: string
  notification?: 'mock_recorded' | 'pending' | 'failed'
  humanAttention?: boolean
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const diff = due_date ? Date.parse(due_date) - now : NaN
  const minutes = Math.ceil(Math.abs(diff) / 60000)
  return <section aria-label="Service deadline" className="flex flex-col gap-1">
    {stage && <strong>{stage}</strong>}
    {due_date && Number.isFinite(diff) ? <time dateTime={due_date}>
      {new Date(due_date).toLocaleString()} · {Math.floor(minutes / 60)}h {minutes % 60}m {diff > 0 ? 'left' : 'overdue'}
    </time> : <span>Deadline unavailable</span>}
    {risk_classification && <span>Predicted risk · {risk_classification}</span>}
    {notification && <span>Notification · {notification === 'mock_recorded' ? 'Recorded in demo' : notification}</span>}
    {humanAttention && <strong>Human attention required</strong>}
  </section>
}
