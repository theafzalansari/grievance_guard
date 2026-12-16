import { apiGet } from './apiClient'

export type SlaStatus = 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'RESOLVED'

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
  priority: string
  grievance_status: string
  sla_days: number | null
  submission_timestamp: string | null
  due_date: string | null
  elapsed_hours: number
  remaining_hours: number
  overdue_hours: number
  sla_status: SlaStatus
  policy_available: boolean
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
