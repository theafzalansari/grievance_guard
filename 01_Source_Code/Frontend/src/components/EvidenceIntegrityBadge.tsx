import type { EvidenceIntegrityReport } from '../services/grievanceService'

function formatLocalTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unavailable'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unavailable'
  return date.toLocaleString()
}

export function EvidenceTimes({ captured, uploaded }: {
  captured?: string | null
  uploaded?: string | null
}) {
  return (
    <div className="flex flex-col gap-1 rounded bg-[var(--color-surface)] px-2 py-1 text-[13px] leading-5 font-medium tabular-nums text-[var(--color-ink)]">
      <span>Captured: {formatLocalTimestamp(captured)}</span>
      <span>Uploaded: {formatLocalTimestamp(uploaded)}</span>
    </div>
  )
}

export function EvidenceIntegrityBadge({ report }: { report: EvidenceIntegrityReport }) {
  const isVerified =
    report.is_real_camera === true ||
    report.status === 'verified_camera' ||
    (report.is_real_camera === undefined &&
      report.status === undefined &&
      report.trust_level === 'high')

  const capturedAt = report.captured_at ?? report.original_time
  const uploadedAt = report.uploaded_at ?? report.server_received_at
  const reasons = report.reasons ?? []

  return (
    <section
      aria-label="Evidence integrity"
      className={`flex flex-col gap-1 rounded-lg border px-3 py-2 type-body-xs ${
        isVerified
          ? 'border-green-600 bg-green-50 text-green-800'
          : 'border-red-600 bg-red-50 text-red-800'
      }`}
    >
      <strong className="text-[13px] font-semibold">
        {isVerified ? 'Verified Camera Photo' : 'Not a Verified Camera Photo'}
      </strong>
      <EvidenceTimes captured={capturedAt} uploaded={uploadedAt} />
      {!isVerified && reasons.length > 0 && (
        <ul className="m-0 mt-0.5 list-disc pl-4" aria-label="Verification reasons">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
