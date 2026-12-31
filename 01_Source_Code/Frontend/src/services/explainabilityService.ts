import { apiGet } from './apiClient'
import type { EvidenceIntegrityReport } from './grievanceService'

export interface ActionLogItem {
  action_id: string
  event_type: string
  grievance_id: string
  actor_type: string
  actor_id?: string | null
  correlation_id?: string | null
  trace_id?: string | null
  policy_rule_id?: string | null
  reasoning_summary?: string | null
  execution_status: 'SUCCEEDED' | 'FAILED' | 'SKIPPED' | 'PENDING'
  retry_count: number
  error_summary?: string | null
  payload_summary: Record<string, unknown>
  timestamp: string
}

export interface WebhookDeliveryItem {
  delivery_id: string
  action_id?: string | null
  event_type: string
  grievance_id: string
  endpoint_label: string
  delivery_status: 'DELIVERED' | 'FAILED' | 'SKIPPED' | 'BLOCKED_SSRF'
  http_status?: number | null
  retry_count: number
  idempotency_key: string
  error_summary?: string | null
  timestamp: string
}

export interface GlassBoxCaseCard {
  grievance_id: string
  status: string
  is_sensitive: boolean
  identity_hiding_required: boolean
  evidence_integrity?: Array<{
    evidence_id: string
    original_filename: string
    integrity_report: EvidenceIntegrityReport
  }>
  intake: {
    executed: boolean
    original_language?: string | null
    detected_language?: string | null
    ai_summary?: string | null
    predicted_category?: string | null
    predicted_category_id?: string | null
    confidence?: string | number | null
    model_provider?: string | null
    model_name?: string | null
  }
  historical_rag: {
    executed: boolean
    rag_status?: 'executed_matches' | 'executed_no_matches' | 'not_executed' | 'disabled' | 'unavailable'
    status_detail?: string | null
    vector_corpus_count?: number | null
    retrieval_service?: string | null
    similar_cases_count: number
    precedents: Array<{
      grievance_id: string
      category?: string | null
      similarity_score?: number | null
      summary?: string | null
    }>
    retrieved_at?: string | null
  }
  policy: {
    executed: boolean
    applied_rule_ids: string[]
    rule_explanations: string[]
    category_master_id?: string | null
    is_sensitive: boolean
    requires_human_review: boolean
    human_review_reason?: string | null
    priority_score?: number | null
    priority_band?: string | null
    priority_explanation?: string | null
  }
  decision: {
    selected_department?: string | null
    department_id?: string | null
    routing_reason?: string | null
    decision_confidence?: string | number | null
    decision_timestamp?: string | null
    sla_risk?: string | null
    sla_explanation?: string | null
  }
  action: {
    assignment_result?: string | null
    escalations: Array<{
      escalation_id?: string
      escalation_level?: string
      sla_status?: string
      created_at?: string
    }>
    resolution_status?: string | null
    citizen_confirmation_status?: string | null
    dispute_reason?: string | null
    actions: ActionLogItem[]
    webhook_deliveries: WebhookDeliveryItem[]
  }
  observability: {
    internal_trace_id?: string | null
    langfuse_trace_id?: string | null
    langfuse_trace_url?: string | null
    langfuse_public_url?: string | null
    trace_status: string
    action_ids: string[]
    audit_timeline: Array<{
      event_id: string
      event_type: string
      actor_type: string
      actor_id?: string | null
      policy_rule_id?: string | null
      model_name?: string | null
      confidence?: string | number | null
      reasoning_summary?: string | null
      timestamp: string
    }>
  }
}

export async function fetchGrievanceExplainability(
  grievanceId: string,
  scope: 'officer' | 'department' = 'officer',
  signal?: AbortSignal,
): Promise<GlassBoxCaseCard> {
  const path =
    scope === 'department'
      ? `/api/v1/department/grievances/${encodeURIComponent(grievanceId)}/explainability`
      : `/api/v1/grievances/${encodeURIComponent(grievanceId)}/explainability`
  return apiGet<GlassBoxCaseCard>(path, signal)
}

export async function fetchAdminActions(
  params: { grievance_id?: string; actor_type?: string; execution_status?: string; page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<{ items: ActionLogItem[]; total: number; page: number; page_size: number; total_pages: number }> {
  const qs = new URLSearchParams()
  if (params.grievance_id) qs.set('grievance_id', params.grievance_id)
  if (params.actor_type) qs.set('actor_type', params.actor_type)
  if (params.execution_status) qs.set('execution_status', params.execution_status)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet(`/api/v1/admin/observability/actions${q ? `?${q}` : ''}`, signal)
}

export async function fetchAdminWebhooks(
  params: { grievance_id?: string; delivery_status?: string; page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<{ items: WebhookDeliveryItem[]; total: number; page: number; page_size: number; total_pages: number }> {
  const qs = new URLSearchParams()
  if (params.grievance_id) qs.set('grievance_id', params.grievance_id)
  if (params.delivery_status) qs.set('delivery_status', params.delivery_status)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet(`/api/v1/admin/observability/webhooks${q ? `?${q}` : ''}`, signal)
}
