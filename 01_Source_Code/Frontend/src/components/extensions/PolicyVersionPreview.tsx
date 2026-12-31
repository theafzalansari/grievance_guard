import {
  AlertCircle,
  CheckCircle2,
  Eye,
  History,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import type {
  PolicySummary,
  PolicyVersionPreviewProps,
  PolicyVersionStatus,
} from './types'

const VERSION_STATUS_META: Record<
  PolicyVersionStatus,
  { label: string; bg: string; border: string; color: string }
> = {
  active: {
    label: 'Active',
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.28)',
    color: '#047857',
  },
  staged: {
    label: 'Staged',
    bg: 'var(--color-champagne)',
    border: 'var(--color-champagne-border)',
    color: 'var(--color-champagne-ink)',
  },
  archived: {
    label: 'Archived',
    bg: 'var(--color-surface)',
    border: 'var(--color-hairline)',
    color: 'var(--color-muted)',
  },
  rejected: {
    label: 'Rejected',
    bg: 'rgba(239, 68, 68, 0.08)',
    border: 'rgba(239, 68, 68, 0.26)',
    color: '#b91c1c',
  },
}

const SUMMARY_FIELDS: ReadonlyArray<{
  key: keyof PolicySummary
  label: string
}> = [
  { key: 'department_id', label: 'department_id' },
  { key: 'assignee', label: 'assignee' },
  { key: 'sla_days', label: 'sla_days' },
  { key: 'due_at', label: 'due_at' },
  { key: 'requires_human_review', label: 'requires_human_review' },
  { key: 'evidence_mode', label: 'evidence_mode' },
  { key: 'escalation_hours', label: 'escalation_hours' },
  { key: 'identity_hiding', label: 'identity_hiding' },
  { key: 'sensitive', label: 'sensitive' },
]

function formatValue(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined || val === '') return '—'
  if (typeof val === 'boolean') return val ? 'Yes' : 'No'
  return String(val)
}

export function PolicyVersionPreview({
  active_version = null,
  versions,
  preview_policy = null,
  validation_errors = [],
  loading = false,
  error = null,
  can_activate = false,
  onRetry,
  onPreview,
  onActivate,
}: PolicyVersionPreviewProps) {
  const activeEntry =
    versions.find((v) => v.version === active_version) ??
    versions.find((v) => v.status === 'active') ??
    null
  const activeSummary = activeEntry?.policy_summary ?? null
  const hasValidationErrors = validation_errors.length > 0

  return (
    <section
      aria-label="Policy version history and preview"
      className="rounded-xl p-4 sm:p-5"
      style={{
        backgroundColor: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--color-hairline)]">
        <div className="flex items-center gap-2">
          <History
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            style={{ color: 'var(--color-ink)' }}
          />
          <h3
            className="m-0 text-[15px] font-semibold tracking-[-0.01em]"
            style={{ color: 'var(--color-ink)' }}
          >
            Policy Version Preview
          </h3>
          {activeEntry && (
            <span
              className="rounded-md px-2 py-0.5 text-[11px] font-mono font-medium"
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.28)',
                color: '#047857',
              }}
            >
              Active: {activeEntry.version}
            </span>
          )}
        </div>

        <span
          className="text-[12px]"
          style={{ color: 'var(--color-muted)' }}
        >
          Server-side authorization required to activate
        </span>
      </div>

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
          Loading policy versions…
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
      {!loading && !error && versions.length === 0 && (
        <div
          className="mt-4 rounded-lg p-5 text-center text-[13px]"
          style={{
            backgroundColor: 'var(--color-surface-soft)',
            border: '1px dashed var(--color-hairline-strong)',
            color: 'var(--color-muted)',
          }}
        >
          No policy versions available.
        </div>
      )}

      {/* Main Content */}
      {!loading && !error && versions.length > 0 && (
        <div className="mt-4 flex flex-col gap-5">
          {/* Validation Errors Table */}
          {hasValidationErrors && (
            <div
              role="alert"
              className="overflow-hidden rounded-lg"
              style={{
                border: '1px solid rgba(239, 68, 68, 0.28)',
                backgroundColor: 'rgba(239, 68, 68, 0.04)',
              }}
            >
              <div
                className="flex items-center gap-2 px-3.5 py-2 text-[12px] font-semibold"
                style={{
                  borderBottom: '1px solid rgba(239, 68, 68, 0.2)',
                  color: '#b91c1c',
                }}
              >
                <ShieldAlert size={14} strokeWidth={2} aria-hidden="true" />
                <span>
                  Validation errors ({validation_errors.length}) — activation disabled until resolved
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr
                      style={{
                        borderBottom: '1px solid rgba(239, 68, 68, 0.16)',
                        color: '#991b1b',
                      }}
                    >
                      <th scope="col" className="px-3.5 py-2 font-semibold">File</th>
                      <th scope="col" className="px-3.5 py-2 font-semibold">Row</th>
                      <th scope="col" className="px-3.5 py-2 font-semibold">Cause</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation_errors.map((err, idx) => (
                      <tr
                        key={`${err.file}-${err.row}-${idx}`}
                        style={{
                          borderTop:
                            idx > 0 ? '1px solid rgba(239, 68, 68, 0.12)' : undefined,
                          color: 'var(--color-ink)',
                        }}
                      >
                        <td className="px-3.5 py-2 font-mono">{err.file}</td>
                        <td className="px-3.5 py-2 font-mono">{err.row}</td>
                        <td className="px-3.5 py-2">{err.cause}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Active vs Preview Effective Policy Comparison */}
          {(activeSummary || preview_policy) && (
            <div className="overflow-hidden rounded-lg border border-[var(--color-hairline)]">
              <div
                className="flex items-center gap-2 px-3.5 py-2 text-[12px] font-semibold"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderBottom: '1px solid var(--color-hairline)',
                  color: 'var(--color-ink)',
                }}
              >
                <ShieldCheck size={14} strokeWidth={1.9} aria-hidden="true" />
                <span>Effective Policy Comparison</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr
                      style={{
                        borderBottom: '1px solid var(--color-hairline)',
                        color: 'var(--color-muted)',
                      }}
                    >
                      <th scope="col" className="px-3.5 py-2 font-medium">Field</th>
                      <th scope="col" className="px-3.5 py-2 font-medium">
                        Active{activeEntry ? ` (${activeEntry.version})` : ''}
                      </th>
                      <th scope="col" className="px-3.5 py-2 font-medium">Preview</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SUMMARY_FIELDS.map(({ key, label }) => {
                      const activeVal = formatValue(activeSummary?.[key])
                      const previewVal = formatValue(preview_policy?.[key])
                      const changed =
                        Boolean(activeSummary && preview_policy) && activeVal !== previewVal

                      return (
                        <tr
                          key={key}
                          style={{
                            borderTop: '1px solid var(--color-hairline)',
                            backgroundColor: changed
                              ? 'var(--color-primary-soft)'
                              : 'var(--color-canvas)',
                          }}
                        >
                          <td
                            className="px-3.5 py-2 font-mono font-medium"
                            style={{ color: 'var(--color-body)' }}
                          >
                            {label}
                          </td>
                          <td
                            className="px-3.5 py-2 font-mono"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            {activeVal}
                          </td>
                          <td
                            className="px-3.5 py-2 font-mono"
                            style={{
                              color: changed ? 'var(--color-ink)' : 'var(--color-muted)',
                              fontWeight: changed ? 600 : 400,
                            }}
                          >
                            {previewVal}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Version History List */}
          <div>
            <h4
              className="m-0 mb-2.5 text-[12px] font-semibold uppercase tracking-[0.05em]"
              style={{ color: 'var(--color-muted)' }}
            >
              Version History
            </h4>
            <ul className="m-0 list-none p-0 flex flex-col gap-2.5">
              {versions.map((entry) => {
                const meta = VERSION_STATUS_META[entry.status]
                const activateDisabled =
                  !can_activate ||
                  hasValidationErrors ||
                  entry.status === 'active' ||
                  entry.status === 'rejected'

                return (
                  <li
                    key={entry.version}
                    className="rounded-lg p-3.5"
                    style={{
                      backgroundColor: 'var(--color-surface-soft)',
                      border: '1px solid var(--color-hairline)',
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="font-mono text-[13px] font-semibold"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            {entry.version}
                          </span>
                          {entry.label && (
                            <span
                              className="text-[13px] font-medium"
                              style={{ color: 'var(--color-body)' }}
                            >
                              {entry.label}
                            </span>
                          )}
                          <span
                            className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: meta.bg,
                              border: `1px solid ${meta.border}`,
                              color: meta.color,
                            }}
                          >
                            {meta.label}
                          </span>
                        </div>

                        {entry.activated_at && (
                          <p
                            className="m-0 mt-1 text-[12px]"
                            style={{ color: 'var(--color-muted)' }}
                          >
                            Activated: <span className="font-mono">{entry.activated_at}</span>
                          </p>
                        )}
                        {entry.notes && (
                          <p
                            className="m-0 mt-1 text-[12px]"
                            style={{ color: 'var(--color-body)' }}
                          >
                            {entry.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {onPreview && (
                          <button
                            type="button"
                            onClick={() => onPreview(entry)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer btn-mainline-secondary"
                          >
                            <Eye size={13} strokeWidth={1.9} aria-hidden="true" />
                            <span>Preview</span>
                          </button>
                        )}
                        {onActivate && (
                          <button
                            type="button"
                            disabled={activateDisabled}
                            onClick={() => onActivate(entry)}
                            title={
                              hasValidationErrors
                                ? 'Resolve validation errors before activating'
                                : !can_activate
                                  ? 'Server-side authorization required'
                                  : undefined
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 btn-mainline-primary"
                          >
                            <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                            <span>Activate</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
