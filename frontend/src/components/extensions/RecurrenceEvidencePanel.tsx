import {
  AlertCircle,
  Calendar,
  ClipboardCheck,
  Copy,
  HelpCircle,
  MapPin,
  RefreshCw,
  RotateCcw,
  Shield,
} from 'lucide-react'
import type {
  RecurrenceClassification,
  RecurrenceEvidenceItem,
  RecurrenceEvidencePanelProps,
} from './types'

const SECTION_META: Record<
  RecurrenceClassification,
  { title: string; subtitle: string; badgeBg: string; badgeBorder: string; badgeColor: string }
> = {
  same_incident_duplicate: {
    title: 'Same-Incident Duplicates',
    subtitle: 'Reports referencing the same open or concurrent civic incident for officer consolidation review.',
    badgeBg: 'var(--color-surface)',
    badgeBorder: 'var(--color-hairline-strong)',
    badgeColor: 'var(--color-ink)',
  },
  post_repair_recurrence: {
    title: 'Post-Repair Recurrence',
    subtitle: 'New reports filed after a prior recorded resolution date. Human inspection is advised to verify field conditions.',
    badgeBg: 'rgba(245, 158, 11, 0.1)',
    badgeBorder: 'rgba(245, 158, 11, 0.28)',
    badgeColor: '#92400e',
  },
  uncertain: {
    title: 'Needs Review / Uncertain',
    subtitle: 'Insufficient signal to distinguish duplicate reporting from recurrence without officer review.',
    badgeBg: 'var(--color-primary-soft)',
    badgeBorder: 'var(--color-primary-border)',
    badgeColor: 'var(--color-body)',
  },
}

function SectionIcon({ classification }: { classification: RecurrenceClassification }) {
  if (classification === 'same_incident_duplicate') {
    return <Copy size={14} strokeWidth={1.9} aria-hidden="true" />
  }
  if (classification === 'post_repair_recurrence') {
    return <RotateCcw size={14} strokeWidth={1.9} aria-hidden="true" />
  }
  return <HelpCircle size={14} strokeWidth={1.9} aria-hidden="true" />
}

export function RecurrenceEvidencePanel({
  grievance_id,
  items,
  identity_hiding_required = false,
  is_sensitive = false,
  loading = false,
  error = null,
  onRetry,
  onProposeInspection,
}: RecurrenceEvidencePanelProps) {
  const panelProtected = identity_hiding_required || is_sensitive

  const groups: ReadonlyArray<{
    classification: RecurrenceClassification
    entries: RecurrenceEvidenceItem[]
  }> = [
    {
      classification: 'same_incident_duplicate',
      entries: items.filter((item) => item.classification === 'same_incident_duplicate'),
    },
    {
      classification: 'post_repair_recurrence',
      entries: items.filter((item) => item.classification === 'post_repair_recurrence'),
    },
    {
      classification: 'uncertain',
      entries: items.filter((item) => item.classification === 'uncertain'),
    },
  ]

  const visibleGroups = groups.filter((group) => group.entries.length > 0)

  return (
    <section
      aria-label={`Recurrence and duplicate evidence for ${grievance_id}`}
      className="rounded-xl p-4 sm:p-5"
      style={{
        backgroundColor: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--color-hairline)]">
        <div className="flex items-center gap-2">
          <RotateCcw
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            style={{ color: 'var(--color-ink)' }}
          />
          <h3
            className="m-0 text-[15px] font-semibold tracking-[-0.01em]"
            style={{ color: 'var(--color-ink)' }}
          >
            Recurrence Evidence
          </h3>
          <span
            className="rounded-md px-2 py-0.5 text-[11px] font-mono"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-muted)',
            }}
          >
            {grievance_id}
          </span>
        </div>

        <span
          className="text-[12px]"
          style={{ color: 'var(--color-muted)' }}
        >
          Advisory comparison only — requires officer verification
        </span>
      </div>

      {/* Panel-level Identity Protection Notice */}
      {panelProtected && (
        <div
          role="note"
          className="mt-4 flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-[12px] font-medium"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline-strong)',
            color: 'var(--color-body)',
          }}
        >
          <Shield size={14} strokeWidth={2} aria-hidden="true" className="shrink-0" />
          <span>Identity protection active — reporter details are redacted for this case.</span>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div
          role="status"
          aria-busy="true"
          className="mt-4 rounded-lg p-4 text-[13px]"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            color: 'var(--color-muted)',
          }}
        >
          Loading recurrence evidence…
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg p-3.5 text-[13px]"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            color: '#b91c1c',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} strokeWidth={1.9} aria-hidden="true" className="shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer btn-mainline-secondary"
            >
              <RefreshCw size={13} strokeWidth={2} aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && items.length === 0 && (
        <div
          className="mt-4 rounded-lg p-5 text-center text-[13px]"
          style={{
            backgroundColor: 'var(--color-surface-soft)',
            border: '1px dashed var(--color-hairline-strong)',
            color: 'var(--color-muted)',
          }}
        >
          No duplicate or recurrence evidence linked to {grievance_id}.
        </div>
      )}

      {/* Separated Evidence Sections */}
      {!loading && !error && visibleGroups.length > 0 && (
        <div className="mt-4 flex flex-col gap-5">
          {visibleGroups.map(({ classification, entries }) => {
            const meta = SECTION_META[classification]

            return (
              <section
                key={classification}
                aria-label={meta.title}
                className="rounded-lg p-3.5 sm:p-4"
                style={{
                  backgroundColor: 'var(--color-surface-soft)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--color-hairline)]">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-semibold"
                      style={{
                        backgroundColor: meta.badgeBg,
                        border: `1px solid ${meta.badgeBorder}`,
                        color: meta.badgeColor,
                      }}
                    >
                      <SectionIcon classification={classification} />
                      <span>{meta.title}</span>
                    </span>
                    <span
                      className="text-[12px] font-mono"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      {entries.length}
                    </span>
                  </div>
                </div>

                <p
                  className="m-0 mt-2 text-[12px]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {meta.subtitle}
                </p>

                <ul className="m-0 mt-3 list-none p-0 flex flex-col gap-2.5">
                  {entries.map((item) => {
                    const itemProtected =
                      panelProtected || Boolean(item.is_sensitive) || Boolean(item.identity_hiding_required)

                    return (
                      <li
                        key={`${classification}-${item.case_id}`}
                        className="rounded-lg p-3.5"
                        style={{
                          backgroundColor: 'var(--color-canvas)',
                          border: '1px solid var(--color-hairline)',
                        }}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="font-mono text-[13px] font-semibold"
                              style={{ color: 'var(--color-ink)' }}
                            >
                              {item.case_id}
                            </span>
                            {item.incident_id && (
                              <span
                                className="rounded px-1.5 py-0.5 font-mono text-[11px]"
                                style={{
                                  backgroundColor: 'var(--color-surface)',
                                  border: '1px solid var(--color-hairline)',
                                  color: 'var(--color-body)',
                                }}
                              >
                                Incident: {item.incident_id}
                              </span>
                            )}
                          </div>

                          {onProposeInspection && (
                            <button
                              type="button"
                              onClick={() => onProposeInspection(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer btn-mainline-secondary"
                            >
                              <ClipboardCheck size={13} strokeWidth={1.9} aria-hidden="true" />
                              <span>Propose Inspection</span>
                            </button>
                          )}
                        </div>

                        {/* Metadata Row */}
                        <div
                          className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} strokeWidth={1.8} aria-hidden="true" />
                            <span>{item.locality}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={12} strokeWidth={1.8} aria-hidden="true" />
                            <span>Reported: {item.reported_date}</span>
                          </span>
                          {(classification === 'post_repair_recurrence' ||
                            item.prior_resolution_date) &&
                            item.prior_resolution_date && (
                              <span
                                className="inline-flex items-center gap-1 font-medium"
                                style={{ color: '#92400e' }}
                              >
                                <RotateCcw size={12} strokeWidth={1.9} aria-hidden="true" />
                                <span>Prior resolution: {item.prior_resolution_date}</span>
                              </span>
                            )}
                        </div>

                        {/* Reporter label or identity protection notice */}
                        {itemProtected ? (
                          <p
                            className="m-0 mt-2 inline-flex items-center gap-1.5 text-[12px]"
                            style={{ color: 'var(--color-muted)' }}
                          >
                            <Shield size={12} strokeWidth={1.9} aria-hidden="true" />
                            <span>Protected identity — reporter details redacted.</span>
                          </p>
                        ) : (
                          item.reporter_label && (
                            <p
                              className="m-0 mt-2 text-[12px]"
                              style={{ color: 'var(--color-muted)' }}
                            >
                              Reporter: <span style={{ color: 'var(--color-body)' }}>{item.reporter_label}</span>
                            </p>
                          )
                        )}

                        {/* Redacted summary */}
                        <p
                          className="m-0 mt-2 text-[13px] leading-[1.5]"
                          style={{ color: 'var(--color-body)' }}
                        >
                          {item.summary_redacted}
                        </p>

                        {/* Proposed inspection note */}
                        {item.proposed_inspection && (
                          <p
                            className="m-0 mt-2 text-[12px]"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            <span className="font-semibold">Proposed inspection:</span>{' '}
                            {item.proposed_inspection}
                          </p>
                        )}

                        {/* Uncertainties list */}
                        {item.uncertainties.length > 0 && (
                          <div
                            className="mt-2.5 rounded-md px-3 py-2"
                            style={{
                              backgroundColor: 'var(--color-surface)',
                              border: '1px solid var(--color-hairline)',
                            }}
                          >
                            <p
                              className="m-0 text-[11px] font-semibold uppercase tracking-[0.04em]"
                              style={{ color: 'var(--color-muted)' }}
                            >
                              Uncertainties
                            </p>
                            <ul
                              className="m-0 mt-1 pl-4 text-[12px] leading-[1.5]"
                              style={{ color: 'var(--color-body)' }}
                            >
                              {item.uncertainties.map((u, idx) => (
                                <li key={`${item.case_id}-u-${idx}`}>{u}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </section>
  )
}
