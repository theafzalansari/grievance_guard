import { EvidenceViewerSection } from './EvidenceViewerSection'
import type { Grievance } from '../services/grievanceService'
import { AIImageDetectionCard } from './AIImageDetectionCard'
import { LinkedIncidentCard } from './LinkedIncidentCard'
import { ResolutionEvidenceSection } from './ResolutionEvidenceSection'

export function CaseEvidence({ record }: { record: Grievance }) {
  const pending = record.status === 'pending_citizen_confirmation'
  const stored = Boolean(record.complaint_evidence?.length || record.resolution_evidence?.length)
  if (!stored && !record.attachments?.length && !record.resolution_attachments?.length &&
      !record.resolution_image_check && !record.linked_incident && !pending) return null

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:col-span-2 lg:col-span-3">
      {record.linked_incident && <LinkedIncidentCard incident={record.linked_incident} />}
      <ResolutionEvidenceSection
        beforeAttachments={record.attachments}
        afterAttachments={record.resolution_attachments}
        imageCheck={record.resolution_image_check}
        showMissingCheckNotice={pending}
      />
      {stored && (
        <EvidenceViewerSection
          key={`evidence-${record.grievance_id}`}
          grievanceId={record.grievance_id}
          scope="grievances"
          complaintEvidence={record.complaint_evidence}
          resolutionEvidence={record.resolution_evidence}
        />
      )}
      <AIImageDetectionCard
        key={`detection-${record.grievance_id}`}
        grievanceId={record.grievance_id}
        hasComplaintImages={Boolean(record.attachments?.length || record.complaint_evidence?.some(e => e.evidence_type === 'image'))}
        hasResolutionImages={Boolean(record.resolution_attachments?.length || record.resolution_evidence?.some(e => e.evidence_type === 'image'))}
      />
    </div>
  )
}
