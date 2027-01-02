import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { formatLocaleDateTime, formatStatusLabel } from '../i18n/formatters'
import type { Grievance } from '../services/grievanceService'
import {
  confirmCitizenResolution,

  type CitizenGrievanceSummary,
} from '../services/roleWorkspaceService'
import { disputeAndRefresh as disputeCitizenResolution } from '../continuity/store'
import { SlaStatus } from '../continuity/status'
import { useContinuity } from '../continuity/store'
import { Button } from './Button'
import { EvidenceViewerSection } from './EvidenceViewerSection'
import { ResolutionEvidenceSection } from './ResolutionEvidenceSection'

interface CitizenResolutionPanelProps {
  grievance: CitizenGrievanceSummary | Grievance
  onUpdated: (updated: Grievance) => void
}

export function CitizenResolutionPanel({ grievance, onUpdated }: CitizenResolutionPanelProps) {
  const sla = useContinuity().cases[grievance.grievance_id]?.sla ?? ('sla' in grievance ? grievance.sla : null)
  const { language, t } = useLanguage()
  const [confirmStep, setConfirmStep] = useState(false)
  const [disputeOpen, setDisputeOpen] = useState(false)
  const [disputeReason, setDisputeReason] = useState('')
  const [additionalExplanation, setAdditionalExplanation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const isPending = grievance.status === 'pending_citizen_confirmation'

  const handleConfirm = async () => {
    if (submitting || !isPending) return
    setSubmitting(true)
    setError(null)
    try {
      const updated = await confirmCitizenResolution(grievance.grievance_id)
      setConfirmStep(false)
      setSuccessMessage(t('resolution.confirmSuccess'))
      onUpdated(updated)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to confirm resolution.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDispute = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting || !isPending) return
    const trimmed = disputeReason.trim()
    if (trimmed.length < 5) {
      setError('Please enter a dispute reason (at least 5 characters).')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const updated = await disputeCitizenResolution(grievance.grievance_id, {
        dispute_reason: trimmed,
        additional_explanation: additionalExplanation.trim() || undefined,
      })
      setDisputeOpen(false)
      setDisputeReason('')
      setAdditionalExplanation('')
      setSuccessMessage(t('resolution.disputeSuccess'))
      onUpdated(updated)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit dispute.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {sla && <SlaStatus {...sla} />}
      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 p-3 type-body-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-primary)',
            borderRadius: 'var(--radius-xs)',
            color: 'var(--color-ink)',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={15} strokeWidth={1.75} style={{ color: 'var(--color-primary)', marginTop: '1px', flexShrink: 0 }} />
          <span>{successMessage}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 type-body-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 'var(--radius-xs)',
            color: 'var(--color-primary)',
            fontWeight: 600,
          }}
        >
          <AlertCircle size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isPending && (
        <div
          className="p-4 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-primary)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="type-heading-sm m-0" style={{ color: 'var(--color-ink)' }}>
              {t('resolution.pendingTitle')}
            </h4>
            <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {formatStatusLabel(grievance.status, t)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 type-body-xs">
            <div>
              <span style={{ color: 'var(--color-muted)' }}>{t('resolution.remarksLabel')}: </span>
              <p className="m-0 mt-0.5 type-body-sm" style={{ color: 'var(--color-ink)' }}>
                {grievance.resolution_note || '—'}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              {grievance.resolution_proposed_by_name && (
                <span>
                  <strong style={{ color: 'var(--color-muted)' }}>{t('resolution.proposedBy')}: </strong>
                  {grievance.resolution_proposed_by_name}
                </span>
              )}
              {grievance.resolution_proposed_at && (
                <span>
                  <strong style={{ color: 'var(--color-muted)' }}>{t('resolution.proposedAt')}: </strong>
                  {formatLocaleDateTime(grievance.resolution_proposed_at, language)}
                </span>
              )}
              <span>
                <strong style={{ color: 'var(--color-muted)' }}>{t('sidebar.departments')}: </strong>
                {grievance.assigned_department || '—'}
              </span>
            </div>
          </div>

          <ResolutionEvidenceSection
            beforeAttachments={grievance.attachments}
            afterAttachments={grievance.resolution_attachments}
            imageCheck={grievance.resolution_image_check}
            showMissingCheckNotice={true}
          />

          {(Boolean(grievance.complaint_evidence?.length) ||
            Boolean(grievance.resolution_evidence?.length)) && (
            <EvidenceViewerSection
              grievanceId={grievance.grievance_id}
              scope="citizen"
              complaintEvidence={grievance.complaint_evidence}
              resolutionEvidence={grievance.resolution_evidence}
            />
          )}

          <p className="text-sm">If the issue persists, dispute this proposal to reopen the same grievance ID. Missed replies trigger reminders and never close the case as resolved.</p>
          {!confirmStep && !disputeOpen && (
            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button
                variant="primary"
                disabled={submitting}
                onClick={() => {
                  setConfirmStep(true)
                  setDisputeOpen(false)
                }}
              >
                <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('resolution.confirmBtn')}</span>
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => {
                  setDisputeOpen(true)
                  setConfirmStep(false)
                }}
              >
                <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('resolution.disputeBtn')}</span>
              </Button>
            </div>
          )}

          {confirmStep && (
            <div
              className="p-3 flex flex-col gap-2.5"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {t('resolution.confirmPrompt')}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={submitting} onClick={() => void handleConfirm()}>
                  <span>{error ? 'Retry' : t('resolution.confirmSubmit')}</span>
                </Button>
                <Button variant="secondary" disabled={submitting} onClick={() => setConfirmStep(false)}>
                  <span>{t('common.cancel')}</span>
                </Button>
              </div>
            </div>
          )}

          {disputeOpen && (
            <form
              onSubmit={handleDispute}
              className="p-3 flex flex-col gap-3"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {t('resolution.disputeTitle')}
              </p>
              <label className="flex flex-col gap-1">
                <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                  {t('resolution.disputeReasonLabel')}
                </span>
                <textarea
                  rows={2}
                  required
                  minLength={5}
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder={t('resolution.disputeReasonPlaceholder')}
                  className="p-2.5 type-body-xs"
                  style={{
                    borderRadius: 'var(--radius-xs)',
                    border: '1px solid var(--color-hairline)',
                  }}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                  {t('resolution.disputeExplainLabel')}
                </span>
                <textarea
                  rows={2}
                  value={additionalExplanation}
                  onChange={(e) => setAdditionalExplanation(e.target.value)}
                  className="p-2.5 type-body-xs"
                  style={{
                    borderRadius: 'var(--radius-xs)',
                    border: '1px solid var(--color-hairline)',
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={submitting}>
                  <span>{error ? 'Retry' : t('resolution.disputeSubmitBtn')}</span>
                </Button>
                <Button type="button" variant="secondary" disabled={submitting} onClick={() => setDisputeOpen(false)}>
                  <span>{t('common.cancel')}</span>
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {!isPending &&
        (Boolean(grievance.resolution_attachments?.length) ||
          Boolean(grievance.resolution_image_check)) && (
          <ResolutionEvidenceSection
            beforeAttachments={grievance.attachments}
            afterAttachments={grievance.resolution_attachments}
            imageCheck={grievance.resolution_image_check}
            showMissingCheckNotice={false}
          />
        )}

      {!isPending &&
        (Boolean(grievance.complaint_evidence?.length) ||
          Boolean(grievance.resolution_evidence?.length)) && (
          <EvidenceViewerSection
            grievanceId={grievance.grievance_id}
            scope="citizen"
            complaintEvidence={grievance.complaint_evidence}
            resolutionEvidence={grievance.resolution_evidence}
          />
        )}
    </div>
  )
}
