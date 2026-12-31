import type { Grievance } from '../../services/grievanceService'
import type { GlassBoxCaseCard } from '../../services/explainabilityService'

export type EvidenceMode = 'demo' | 'synthetic' | 'live' | 'disabled'
export type AnswersJson = Record<string, string | number | boolean>
export type EvidenceCase = Pick<Grievance, 'grievance_id' | 'category_id' | 'submission_date' | 'is_sensitive' | 'identity_hiding_required'> & {
  location: Pick<Grievance['location'], 'taluka'>
}

export interface FieldDefinition {
  key: string
  label: string
  type: 'text' | 'number' | 'boolean' | 'select'
  required?: boolean
  options?: readonly string[]
}

export interface EffectivePolicy {
  department_id: string | null
  assignee: string | null
  sla_days: number | null
  due_at: string | null
  escalation_hours: number | null
  requires_human_review: boolean
  identity_hiding: boolean
  sensitive: boolean
  field_definitions: readonly FieldDefinition[]
  missing_fields: readonly string[]
  invalid_fields: readonly string[]
  evidence_mode: EvidenceMode
}

export interface VerificationResult {
  matched_signals: readonly string[]
  differences: readonly string[]
  uncertainty_flags: readonly string[]
  outcome: 'needs_review' | 'request_more_evidence'
}

export type AuditTrace = Pick<GlassBoxCaseCard['observability'], 'audit_timeline'>

export type TaskStatus = 'pending' | 'in_progress' | 'blocked' | 'completed'

export interface LinkedTask {
  task_id: string
  title: string
  owner: string
  deadline: string | null
  required: boolean
  depends_on: string[]
  status: TaskStatus
  can_run_in_parallel?: boolean
  blocked_by?: string[]
}

export interface TaskBoardPanelProps {
  grievance_id: string
  tasks: LinkedTask[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  onSelectTask?: (task: LinkedTask) => void
}

export type PolicyVersionStatus = 'active' | 'staged' | 'archived' | 'rejected'

export type PolicySummary = Pick<
  EffectivePolicy,
  | 'department_id'
  | 'assignee'
  | 'sla_days'
  | 'due_at'
  | 'requires_human_review'
  | 'identity_hiding'
  | 'sensitive'
  | 'evidence_mode'
  | 'escalation_hours'
>

export interface PolicyValidationError {
  file: string
  row: number | string
  cause: string
}

export interface PolicyVersionEntry {
  version: string
  label?: string
  status: PolicyVersionStatus
  activated_at?: string | null
  notes?: string | null
  policy_summary: PolicySummary
}

export interface PolicyVersionPreviewProps {
  active_version?: string | null
  versions: PolicyVersionEntry[]
  preview_policy?: PolicySummary | null
  validation_errors?: PolicyValidationError[]
  loading?: boolean
  error?: string | null
  can_activate?: boolean
  onRetry?: () => void
  onPreview?: (version: PolicyVersionEntry) => void
  onActivate?: (version: PolicyVersionEntry) => void
}

export type RecurrenceClassification =
  | 'same_incident_duplicate'
  | 'post_repair_recurrence'
  | 'uncertain'

export interface RecurrenceEvidenceItem {
  case_id: string
  incident_id?: string | null
  classification: RecurrenceClassification
  locality: string
  reported_date: string
  prior_resolution_date?: string | null
  summary_redacted: string
  uncertainties: string[]
  proposed_inspection?: string | null
  is_sensitive?: boolean
  identity_hiding_required?: boolean
  reporter_label?: string | null
}

export interface RecurrenceEvidencePanelProps {
  grievance_id: string
  items: RecurrenceEvidenceItem[]
  identity_hiding_required?: boolean
  is_sensitive?: boolean
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  onProposeInspection?: (item: RecurrenceEvidenceItem) => void
}
