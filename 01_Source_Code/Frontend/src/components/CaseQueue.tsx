import { IdentityBadge } from './IdentityProtection'
import { Eye } from 'lucide-react'
import type { Grievance } from '../services/grievanceService'
import { PriorityBadge } from './PriorityBadge'
import { RecordIdentity } from './RecordIdentity'
import { StatusBadge } from './StatusBadge'

interface CaseQueueProps {
  items: Grievance[]
  action: 'View' | 'Manage'
  onOpen: (item: Grievance) => void
}

export function CaseQueue({ items, action, onOpen }: CaseQueueProps) {
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[700px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--color-hairline)]">
            <th className="type-body-xs px-5 py-3">Grievance</th>
            <th className="type-body-xs px-4 py-3">Department</th>
            <th className="type-body-xs px-4 py-3">Priority</th>
            <th className="type-body-xs px-4 py-3 text-right">Status</th>
            <th className="type-body-xs sticky right-0 z-10 px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map(item => {
            const area = [item.location.village_or_city, item.location.taluka, item.location.district].filter(Boolean).join(', ')
            const date = item.submission_date || item.created_at
            const risk = item.sla_prediction?.risk_classification
            return (
              <tr key={item.grievance_id} className="border-b border-[var(--color-hairline)] transition-colors">
                <td className="min-w-60 max-w-xs px-5">
                  <RecordIdentity title={item.title} meta={
                    <div className="flex flex-wrap gap-x-2">
                      <span className="font-mono">{item.grievance_id}</span>
                      {item.identity_protected && <IdentityBadge />}<span>{item.language}</span>
                      {date && <time dateTime={date}>{new Date(date).toLocaleDateString()}</time>}
                    </div>
                  } />
                </td>
                <td className="max-w-52 px-4">
                  <p className="m-0 truncate text-sm" title={item.assigned_department || undefined}>{item.assigned_department || 'Unassigned'}</p>
                  <p className="type-body-xs m-0 mt-1 truncate text-[var(--color-muted)]" title={area}>{[item.category, area].filter(Boolean).join(' · ')}</p>
                </td>
                <td className="type-body-xs px-4 whitespace-nowrap">
                  <PriorityBadge priority={(item.priority_band || item.priority || 'medium').toUpperCase()} />
                  {typeof item.priority_score === 'number' && <div className="mt-1">{item.priority_score}/125</div>}
                </td>
                <td className="px-4">
                  <div className="flex flex-col items-end gap-1">
                    <StatusBadge status={item.status} />
                    {(risk === 'AT_RISK' || risk === 'BREACHED') && <StatusBadge status={risk} label={risk === 'AT_RISK' ? 'SLA At Risk' : 'SLA Breached'} />}
                  </div>
                </td>
                <td className="sticky right-0 px-5 text-right">
                  <button type="button" onClick={() => onOpen(item)}
                    aria-label={action === 'View' ? `Inspect ${item.grievance_id}` : undefined}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--color-hairline)] px-3 py-2 text-xs font-semibold hover:bg-[var(--color-canvas)]">
                    <Eye size={14} aria-hidden="true" />
                    {action}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
