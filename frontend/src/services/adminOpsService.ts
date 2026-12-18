import { apiGet, apiPost } from './apiClient'
import type { Grievance } from './grievanceService'

export interface AdminOverviewKpis {
  total_grievances: number
  submitted: number
  in_progress: number
  pending_citizen_confirmation: number
  resolved: number
  escalated: number
  overdue_breached: number
}

export interface DepartmentPerformanceItem {
  department_id: string
  department_name: string
  staff_count: number
  total_assigned: number
  pending: number
  resolved: number
  overdue: number
  escalated: number
  resolution_rate: number
  avg_resolution_hours: number | null
}

export interface OfficerPerformanceItem {
  user_id: string
  full_name: string
  email: string
  role: string
  department_id: string | null
  department_name: string | null
  is_active: boolean
  assigned_grievances: number
  pending: number
  resolved: number
  overdue: number
  escalated: number
  avg_resolution_hours: number | null
  last_activity_at: string | null
}

export interface PriorityAttentionItem {
  grievance_id: string
  title: string
  bucket: string
  status: string
  priority_score: number | null
  priority_band: string | null
  assigned_department: string | null
  sla_status: string | null
  created_at: string
}

export interface OperationalActivityItem {
  event_id: string
  event_type: string
  actor_type: string
  actor_id: string | null
  actor_role: string | null
  grievance_id: string | null
  reasoning_summary: string | null
  timestamp: string
}

export interface AdminOverviewResponse {
  kpis: AdminOverviewKpis
  departments: DepartmentPerformanceItem[]
  officers: OfficerPerformanceItem[]
  priority_attention: PriorityAttentionItem[]
  recent_activity: OperationalActivityItem[]
}

export interface AdminDepartmentDetailResponse {
  summary: DepartmentPerformanceItem
  officers: OfficerPerformanceItem[]
  grievances: Grievance[]
  recent_activity: OperationalActivityItem[]
}

export interface AdminOfficerDetailResponse {
  officer: OfficerPerformanceItem
  grievances: Grievance[]
  recent_activity: OperationalActivityItem[]
}

export async function fetchAdminOverview(signal?: AbortSignal): Promise<AdminOverviewResponse> {
  return apiGet<AdminOverviewResponse>('/api/v1/admin/overview', signal)
}

export async function fetchAdminDepartments(
  signal?: AbortSignal,
): Promise<{ items: DepartmentPerformanceItem[]; total: number }> {
  return apiGet('/api/v1/admin/departments', signal)
}

export async function fetchAdminDepartmentDetail(
  departmentId: string,
  signal?: AbortSignal,
): Promise<AdminDepartmentDetailResponse> {
  return apiGet<AdminDepartmentDetailResponse>(
    `/api/v1/admin/departments/${encodeURIComponent(departmentId)}`,
    signal,
  )
}

export async function fetchAdminOfficers(
  signal?: AbortSignal,
): Promise<{ items: OfficerPerformanceItem[]; total: number }> {
  return apiGet('/api/v1/admin/officers', signal)
}

export async function fetchAdminOfficerDetail(
  userId: string,
  signal?: AbortSignal,
): Promise<AdminOfficerDetailResponse> {
  return apiGet<AdminOfficerDetailResponse>(
    `/api/v1/admin/officers/${encodeURIComponent(userId)}`,
    signal,
  )
}

export async function assignAdminGrievance(
  grievanceId: string,
  payload: { department_id: string; assigned_staff_user_id?: string | null; reason?: string | null },
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, typeof payload>(
    `/api/v1/admin/grievances/${encodeURIComponent(grievanceId)}/assign`,
    payload,
    signal,
  )
}

export async function fetchAdminActivity(
  params: {
    actor_type?: string
    actor_id?: string
    event_type?: string
    grievance_id?: string
    include_ai_system?: boolean
    page?: number
    page_size?: number
  } = {},
  signal?: AbortSignal,
): Promise<{ items: OperationalActivityItem[]; total: number; page: number; page_size: number; total_pages: number }> {
  const qs = new URLSearchParams()
  if (params.actor_type) qs.set('actor_type', params.actor_type)
  if (params.actor_id) qs.set('actor_id', params.actor_id)
  if (params.event_type) qs.set('event_type', params.event_type)
  if (params.grievance_id) qs.set('grievance_id', params.grievance_id)
  if (params.include_ai_system !== undefined) qs.set('include_ai_system', String(params.include_ai_system))
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet(`/api/v1/admin/activity${q ? `?${q}` : ''}`, signal)
}
