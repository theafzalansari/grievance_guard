import type { OperationalActivityItem } from '../services/adminOpsService'
import { RecordIdentity } from './RecordIdentity'
import { StatusBadge } from './StatusBadge'

export function ActivityList({ items }: { items: OperationalActivityItem[] }) {
  return (
    <ul className="m-0 list-none divide-y divide-[var(--color-hairline)] p-0">
      {items.map(event => (
        <li key={event.event_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <RecordIdentity
            title={event.event_type}
            meta={
              <>
                {event.grievance_id && <span className="mr-2 font-mono">{event.grievance_id}</span>}
                <time dateTime={event.timestamp}>{new Date(event.timestamp).toLocaleString()}</time>
                {event.reasoning_summary && <p className="m-0 mt-1">{event.reasoning_summary}</p>}
              </>
            }
          />
          <StatusBadge status={event.actor_role || event.actor_type} showIcon={false} />
        </li>
      ))}
    </ul>
  )
}
