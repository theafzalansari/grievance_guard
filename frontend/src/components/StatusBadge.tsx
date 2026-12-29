import { AlertTriangle, CheckCircle2, Clock, Info, MinusCircle } from 'lucide-react'

export type SemanticStatusTone = 'green' | 'amber' | 'red' | 'blue' | 'neutral'

export interface SemanticStatusMeta {
  tone: SemanticStatusTone
  label: string
}

const STATUS_META_MAP: Record<string, SemanticStatusMeta> = {
  // GREEN: healthy, completed, verified
  healthy: { tone: 'green', label: 'Healthy' },
  on_track: { tone: 'green', label: 'On Track' },
  resolved: { tone: 'green', label: 'Resolved' },
  closed: { tone: 'green', label: 'Closed' },
  complete: { tone: 'green', label: 'Complete' },
  completed: { tone: 'green', label: 'Completed' },
  confirmed: { tone: 'green', label: 'Confirmed' },
  verified: { tone: 'green', label: 'Verified' },
  no_strong_signals: { tone: 'green', label: 'No Strong Signals' },

  // AMBER: pending review, at risk, awaiting confirmation
  pending: { tone: 'amber', label: 'Pending Review' },
  pending_review: { tone: 'amber', label: 'Pending Review' },
  in_review: { tone: 'amber', label: 'Under Review' },
  under_review: { tone: 'amber', label: 'Under Review' },
  at_risk: { tone: 'amber', label: 'At Risk' },
  pending_citizen_confirmation: { tone: 'amber', label: 'Awaiting Confirmation' },
  awaiting_confirmation: { tone: 'amber', label: 'Awaiting Confirmation' },
  needs_attention: { tone: 'amber', label: 'Needs Attention' },
  early_warning: { tone: 'amber', label: 'At Risk' },
  monitoring: { tone: 'amber', label: 'Monitoring' },
  uncertain: { tone: 'amber', label: 'Needs Review' },

  // RED: breached, overdue, escalated, disputed, critical warnings
  breached: { tone: 'red', label: 'Breached' },
  overdue: { tone: 'red', label: 'Overdue' },
  escalated: { tone: 'red', label: 'Escalated' },
  high_risk: { tone: 'red', label: 'Critical Risk' },
  rejected: { tone: 'red', label: 'Rejected' },
  failed: { tone: 'red', label: 'Failed' },
  disputed: { tone: 'red', label: 'Disputed' },
  reopened: { tone: 'red', label: 'Reopened' },
  suspicious: { tone: 'red', label: 'Critical Warning' },

  // BLUE: submitted, assigned, in progress, informational
  submitted: { tone: 'blue', label: 'Submitted' },
  assigned: { tone: 'blue', label: 'Assigned' },
  triaged: { tone: 'blue', label: 'Triaged' },
  in_progress: { tone: 'amber', label: 'In Progress' },
  active: { tone: 'blue', label: 'Active' },
  info: { tone: 'blue', label: 'Information' },
  information: { tone: 'blue', label: 'Information' },

  // NEUTRAL: unknown, unavailable, unclassified
  unknown: { tone: 'neutral', label: 'Unknown' },
  not_available: { tone: 'neutral', label: 'Not Available' },
  unavailable: { tone: 'neutral', label: 'Not Available' },
  unclassified: { tone: 'neutral', label: 'Unclassified' },
  not_evaluated: { tone: 'neutral', label: 'Not Yet Evaluated' },
  skipped: { tone: 'neutral', label: 'Not Evaluated' },
  archived: { tone: 'neutral', label: 'Archived' },
}

export function getSemanticStatusMeta(rawStatus: string | null | undefined, customLabel?: string): SemanticStatusMeta {
  const normalized = (rawStatus ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')

  const matched = STATUS_META_MAP[normalized]
  if (matched) {
    return customLabel ? { tone: matched.tone, label: customLabel } : matched
  }

  const fallbackLabel =
    customLabel ||
    (rawStatus && rawStatus.trim()
      ? rawStatus.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : 'Unknown')
  return { tone: 'neutral', label: fallbackLabel }
}

function StatusToneIcon({ tone }: { tone: SemanticStatusTone }) {
  if (tone === 'green') return <CheckCircle2 size={12} strokeWidth={2.2} aria-hidden="true" />
  if (tone === 'amber') return <Clock size={12} strokeWidth={2.2} aria-hidden="true" />
  if (tone === 'red') return <AlertTriangle size={12} strokeWidth={2.2} aria-hidden="true" />
  if (tone === 'blue') return <Info size={12} strokeWidth={2.2} aria-hidden="true" />
  return <MinusCircle size={12} strokeWidth={2.2} aria-hidden="true" />
}

export interface StatusBadgeProps {
  status: string | null | undefined
  label?: string
  showIcon?: boolean
  className?: string
}

export function StatusBadge({ status, label, showIcon = true, className = '' }: StatusBadgeProps) {
  const meta = getSemanticStatusMeta(status, label)

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold max-w-full leading-snug whitespace-normal ${className}`}
      style={{
        backgroundColor: `var(--status-${meta.tone}-bg)`,
        border: `1px solid var(--status-${meta.tone}-border)`,
        color: `var(--status-${meta.tone}-text)`,
      }}
      title={meta.label}
    >
      {showIcon && <StatusToneIcon tone={meta.tone} />}
      <span className="min-w-0">{meta.label}</span>
    </span>
  )
}
