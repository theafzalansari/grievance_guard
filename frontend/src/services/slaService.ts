import { apiGet, apiPost } from './apiClient'

export type SlaStatus = 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'RESOLVED'
export type PredictionGroupingLevel = 'category_taluka' | 'category_district' | 'category' | 'global'
export type PredictionConfidence = 'high' | 'medium' | 'low'
export type SlaAlertTier = 'EARLY_WARNING' | 'HIGH_RISK' | 'BREACHED'

export interface SlaSummary {
  total_grievances: number
  total_active: number
  on_track: number
  at_risk: number
  breached: number
  resolved: number
  compliance_percentage: number
}

export interface SlaGrievanceItem {
  grievance_id: string
  title: string
  category_id: string | null
  category: string
  department_id: string | null
  assigned_department: string | null
  broad_location_taluka?: string | null
  priority: string
  priority_score?: number | null
  priority_band?: string | null
  grievance_status: string
  sla_days: number | null
  submission_timestamp: string | null
  due_date: string | null
  elapsed_hours: number
  remaining_hours: number
  overdue_hours: number
  sla_status: SlaStatus
  policy_available: boolean
  predicted_duration_hours?: number | null
  predicted_completion_date?: string | null
  predicted_remaining_hours?: number | null
  historical_median_hours?: number | null
  historical_p25_hours?: number | null
  historical_p75_hours?: number | null
  historical_sample_count?: number
  historical_ratio_to_sla?: number | null
  prediction_grouping_level?: PredictionGroupingLevel | null
  prediction_confidence?: PredictionConfidence | null
  risk_classification?: SlaStatus | null
  risk_explanation?: string | null
  prediction_model_version?: string | null
  prediction_evaluated_at?: string | null
  latest_alert_at?: string | null
}

export interface SlaGrievanceListResponse {
  items: SlaGrievanceItem[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface SlaEscalationItem {
  escalation_id: string
  grievance_id: string
  escalation_level: 'AT_RISK' | 'BREACHED'
  sla_status: SlaStatus
  category_id: string | null
  department_id: string | null
  assigned_department: string | null
  due_date: string | null
  overdue_hours: number
  created_at: string
}

export interface SlaEscalationListResponse {
  items: SlaEscalationItem[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface SlaFilters {
  sla_status?: SlaStatus | ''
  department_id?: string
  priority?: string
  page?: number
  page_size?: number
}

export async function fetchSlaSummary(signal?: AbortSignal): Promise<SlaSummary> {
  return apiGet<SlaSummary>('/api/v1/sla/summary', signal)
}

export async function fetchSlaGrievances(
  filters: SlaFilters = {},
  signal?: AbortSignal,
): Promise<SlaGrievanceListResponse> {
  const params = new URLSearchParams()
  if (filters.sla_status) params.set('sla_status', filters.sla_status)
  if (filters.department_id?.trim()) params.set('department_id', filters.department_id.trim())
  if (filters.priority) params.set('priority', filters.priority)
  if (filters.page) params.set('page', String(filters.page))
  if (filters.page_size) params.set('page_size', String(filters.page_size))
  const q = params.toString()
  return apiGet<SlaGrievanceListResponse>(q ? `/api/v1/sla/grievances?${q}` : '/api/v1/sla/grievances', signal)
}

export async function fetchSlaEscalations(
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<SlaEscalationListResponse> {
  return apiGet<SlaEscalationListResponse>(
    `/api/v1/sla/escalations?page=${page}&page_size=${pageSize}`,
    signal,
  )
}

export async function fetchSlaGrievanceById(
  grievanceId: string,
  signal?: AbortSignal,
): Promise<SlaGrievanceItem> {
  return apiGet<SlaGrievanceItem>(
    `/api/v1/sla/grievances/${encodeURIComponent(grievanceId)}`,
    signal,
  )
}

export interface SlaAlertItem {
  alert_id: string
  grievance_id: string
  alert_tier: SlaAlertTier
  risk_classification: SlaStatus
  category_id: string | null
  department_id: string | null
  assigned_department: string | null
  explanation: string
  active: boolean
  created_at: string
  updated_at: string
}

export interface SlaAlertListResponse {
  items: SlaAlertItem[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface SlaBatchEvaluationResponse {
  evaluated_count: number
  alerts_created: number
  alerts_updated: number
  alerts_cleared: number
  escalations_created: number
  model_version: string
  evaluated_at: string
}

export async function fetchSlaAlerts(
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<SlaAlertListResponse> {
  return apiGet<SlaAlertListResponse>(
    `/api/v1/sla/alerts?active_only=true&page=${page}&page_size=${pageSize}`,
    signal,
  )
}

export async function triggerSlaBatchEvaluation(
  signal?: AbortSignal,
): Promise<SlaBatchEvaluationResponse> {
  return apiPost<SlaBatchEvaluationResponse, Record<string, never>>('/api/v1/sla/evaluate', {}, signal)
}
