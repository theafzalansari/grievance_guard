import type { AuditTrace, EffectivePolicy, EvidenceCase, VerificationResult } from './types'

const labels = new Map([
  ['exact_sha256_reuse', 'Identical image bytes'],
  ['possible_cropped_or_resized_copy', 'Possible crop or resized copy'],
  ['reported_locations_over_100m_apart', 'Reported locations are over 100 metres apart'],
  ['missing_or_invalid_capture_timestamp', 'Capture timestamp missing or invalid'],
  ['location_unavailable', 'Location unavailable'],
  ['visual_relationship_uncertain', 'Image relationship uncertain'],
  ['image_unavailable', 'Image unavailable'],
  ['comparison_withheld', 'Comparison withheld'],
])

export function EvidenceReview({ record, policy, result }: {
  record: EvidenceCase
  policy: EffectivePolicy
  result?: VerificationResult
}) {
  const restricted = record.is_sensitive || record.identity_hiding_required || policy.sensitive || policy.identity_hiding
  const permitted = !restricted && ['demo', 'synthetic'].includes(policy.evidence_mode)
  const groups = [
    ['Matched signals', result?.matched_signals],
    ['Differences', result?.differences],
    ['Uncertainty', result?.uncertainty_flags],
  ] as const
  return <section aria-label="Field evidence review" className="grid gap-3 rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5 text-[var(--color-ink)]">
    <h3 className="font-semibold">Field evidence review · {record.grievance_id}</h3>
    <p>Submitted {record.submission_date || 'date unavailable'} · Category {record.category_id || 'unavailable'}</p>
    <dl className="grid gap-2 sm:grid-cols-2">
      {Object.entries({
        Department: policy.department_id, Assignee: restricted ? 'Withheld' : policy.assignee,
        Taluka: restricted ? 'Withheld' : record.location.taluka,
        'SLA (days)': policy.sla_days, 'Due at': policy.due_at, 'Escalation (hours)': policy.escalation_hours,
        'Human review': 'Required',
      }).map(([label, value]) => <div key={label}><dt className="text-sm text-[var(--color-muted)]">{label}</dt><dd>{value ?? 'Unavailable'}</dd></div>)}
    </dl>
    <strong>{!permitted ? 'Officer review required · comparison withheld' : !result ? 'Awaiting evidence comparison'
      : result.outcome === 'request_more_evidence' ? 'Request more evidence' : 'Officer review required'}</strong>
    <p>An officer must review any differences or possible reuse. Missing metadata leaves the source uncertain and cannot establish misconduct.</p>
    {permitted && groups.map(([heading, values]) => values?.length ? <div key={heading}>
      <h4>{heading}</h4><ul className="list-disc pl-5">{values.map((code, i) => <li key={i}>{labels.get(code) ?? 'Additional signal requires review'}</li>)}</ul>
    </div> : null)}
  </section>
}

// Public view uses only formatted dates and known event labels from the audit response.
export function PublicEvidenceTrace({ observability }: { observability: AuditTrace }) {
  const events = new Map([['GRIEVANCE_CREATED', 'Case submitted'], ['DEPARTMENT_ASSIGNED', 'Department assigned'],
    ['GRIEVANCE_RESOLVED', 'Resolution recorded']])
  return <section aria-label="Public case history"><h3>Case history</h3>
    <ol>{observability.audit_timeline.map((event, i) => {
      const time = Date.parse(event.timestamp)
      return <li key={i}>{events.get(event.event_type) ?? 'Case activity'} · {Number.isFinite(time)
        ? <time dateTime={new Date(time).toISOString()}>{new Date(time).toLocaleDateString()}</time> : 'Date unavailable'}</li>
    })}</ol>
  </section>
}
