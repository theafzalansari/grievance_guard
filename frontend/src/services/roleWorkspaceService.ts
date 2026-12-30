import { apiGet, apiPatch, apiPost, apiPostFormData } from './apiClient'
import type { AuditEvent } from './auditService'
import type { UserProfile } from './authService'
import type {
  EvidenceMediaItem,
  Grievance,
  GrievanceAttachment,
  GrievanceListResponse,
  GrievanceStatus,
  LinkedIncidentSummary,
  ResolutionImageCheck,
} from './grievanceService'
import type { SlaGrievanceListResponse } from './slaService'

export interface CitizenGrievanceSummary {
  identity_protected?: boolean
  grievance_id: string
  title: string
  description: string
  language: string
  category: string
  subcategory?: string | null
  assigned_department?: string | null
  location: { district: string; taluka: string; village_or_city: string }
  priority: string
  status: GrievanceStatus
  submission_date: string
  created_at: string
  updated_at: string
  progress_notes?: Array<{
    note: string
    author_name?: string
    author_role?: string
    created_at: string
  }>
  resolution_note?: string | null
  resolution_proposed_by_name?: string | null
  resolution_proposed_at?: string | null
  attachments?: GrievanceAttachment[]
  complaint_evidence?: EvidenceMediaItem[]
  followed_cluster_id?: string | null
  linked_incident?: LinkedIncidentSummary | null
  resolution_attachments?: GrievanceAttachment[]
  resolution_evidence?: EvidenceMediaItem[]
  resolution_image_check?: ResolutionImageCheck | null
  resolution_history?: Array<{
    attempt_number: number
    proposed_by_name?: string | null
    proposed_by_role?: string | null
    remarks: string
    attachments?: GrievanceAttachment[]
    image_check?: ResolutionImageCheck | null
    proposed_at: string
    outcome: 'pending' | 'confirmed' | 'disputed'
    citizen_feedback?: string | null
    responded_at?: string | null
  }>
  citizen_confirmation_status?: 'pending' | 'confirmed' | 'disputed' | null
  citizen_confirmed_at?: string | null
  dispute_reason?: string | null
  dispute_explanation?: string | null
  disputed_at?: string | null
  reopened_count?: number
  reopened_at?: string | null
  sla?: {
    sla_status: string
    sla_days: number | null
    due_date: string | null
  } | null
}

export interface CitizenOverviewResponse {
  total_submitted: number
  pending_count: number
  in_progress_count: number
  resolved_count: number
  recent_grievances: Pick<CitizenGrievanceSummary,
    'grievance_id' | 'title' | 'category' | 'assigned_department' | 'status' | 'updated_at' | 'identity_protected'
  >[]
}

export interface CitizenGrievanceListResponse {
  items: Pick<CitizenGrievanceSummary,
    'grievance_id' | 'identity_protected' | 'title' | 'category' | 'assigned_department' | 'status'>[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface CitizenNotificationItem {
  grievance_id: string
  title: string
  status: GrievanceStatus
  assigned_department?: string | null
  updated_at: string
  resolution_note?: string | null
}

export interface DepartmentOverviewResponse {
  department_id: string
  department_name?: string | null
  total_assigned: number
  newly_assigned: number
  pending_review: number
  in_progress: number
  resolved: number
  sla_at_risk: number
  overdue: number
}

export interface DepartmentReportsResponse {
  department_id: string
  total_volume: number
  resolved_count: number
  pending_workload: number
  sla_compliance_percentage: number
  category_distribution: Record<string, number>
}

export async function fetchCitizenOverview(signal?: AbortSignal): Promise<CitizenOverviewResponse> {
  return apiGet<CitizenOverviewResponse>('/api/v1/citizen/overview', signal)
}

export async function fetchCitizenGrievances(
  params: { search?: string; status?: string; page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<CitizenGrievanceListResponse> {
  const qs = new URLSearchParams()
  if (params.search?.trim()) qs.set('search', params.search.trim())
  if (params.status) qs.set('status', params.status)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet<CitizenGrievanceListResponse>(q ? `/api/v1/citizen/grievances?${q}` : '/api/v1/citizen/grievances', signal)
}

export async function fetchCitizenGrievanceDetail(
  grievanceId: string,
  signal?: AbortSignal,
): Promise<CitizenGrievanceSummary> {
  return apiGet<CitizenGrievanceSummary>(
    `/api/v1/citizen/grievances/${encodeURIComponent(grievanceId)}`,
    signal,
    30000,
  )
}

export async function fetchCitizenNotifications(
  signal?: AbortSignal,
): Promise<{ items: CitizenNotificationItem[]; total: number }> {
  return apiGet<{ items: CitizenNotificationItem[]; total: number }>('/api/v1/citizen/notifications', signal)
}

export async function fetchDepartmentOverview(signal?: AbortSignal): Promise<DepartmentOverviewResponse> {
  return apiGet<DepartmentOverviewResponse>('/api/v1/department/overview', signal)
}

export async function confirmCitizenResolution(
  grievanceId: string,
  feedback?: string,
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, { feedback?: string }>(
    `/api/v1/citizen/grievances/${encodeURIComponent(grievanceId)}/confirm-resolution`,
    feedback ? { feedback } : {},
    signal,
  )
}

export async function disputeCitizenResolution(
  grievanceId: string,
  payload: { dispute_reason: string; additional_explanation?: string },
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, typeof payload>(
    `/api/v1/citizen/grievances/${encodeURIComponent(grievanceId)}/dispute-resolution`,
    payload,
    signal,
  )
}

export async function fetchDepartmentGrievances(
  params: {
    search?: string
    status?: string
    priority?: string
    category_id?: string
    taluka?: string
    sla_risk?: string
    sort_by?: 'created_at' | 'priority_score' | ''
    page?: number
    page_size?: number
  } = {},
  signal?: AbortSignal,
): Promise<GrievanceListResponse> {
  const qs = new URLSearchParams()
  if (params.search?.trim()) qs.set('search', params.search.trim())
  if (params.status) qs.set('status', params.status)
  if (params.priority) qs.set('priority', params.priority)
  if (params.category_id?.trim()) qs.set('category_id', params.category_id.trim())
  if (params.taluka?.trim()) qs.set('taluka', params.taluka.trim())
  if (params.sla_risk) qs.set('sla_risk', params.sla_risk)
  if (params.sort_by) qs.set('sort_by', params.sort_by)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet<GrievanceListResponse>(q ? `/api/v1/department/grievances?${q}` : '/api/v1/department/grievances', signal)
}

export async function updateDepartmentGrievance(
  grievanceId: string,
  payload: {
    status?: GrievanceStatus
    assigned_staff_user_id?: string | null
    progress_note?: string
    resolution_note?: string
  },
): Promise<Grievance> {
  return apiPatch<Grievance, typeof payload>(
    `/api/v1/department/grievances/${encodeURIComponent(grievanceId)}`,
    payload,
  )
}

export async function proposeDepartmentResolution(
  grievanceId: string,
  payload: { resolution_remarks: string; attachments?: GrievanceAttachment[] },
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, typeof payload>(
    `/api/v1/department/grievances/${encodeURIComponent(grievanceId)}/propose-resolution`,
    payload,
    signal,
  )
}

export async function proposeDepartmentResolutionWithEvidence(
  grievanceId: string,
  payload: { resolution_remarks: string; images?: File[]; video?: File | null },
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
): Promise<Grievance> {
  const formData = new FormData()
  formData.append('resolution_remarks', payload.resolution_remarks)
  for (const img of payload.images ?? []) {
    formData.append('images', img)
  }
  if (payload.video) {
    formData.append('video', payload.video)
  }
  return apiPostFormData<Grievance>(
    `/api/v1/department/grievances/${encodeURIComponent(grievanceId)}/propose-resolution/with-evidence`,
    formData,
    {
      signal: options.signal,
      onProgress: options.onProgress,
    },
  )
}

export async function fetchDepartmentTeam(
  signal?: AbortSignal,
): Promise<{ department_id: string; members: UserProfile[]; total: number }> {
  return apiGet<{ department_id: string; members: UserProfile[]; total: number }>('/api/v1/department/team', signal)
}

export async function fetchDepartmentReports(signal?: AbortSignal): Promise<DepartmentReportsResponse> {
  return apiGet<DepartmentReportsResponse>('/api/v1/department/reports', signal)
}

export async function fetchDepartmentSla(
  params: { sla_status?: string; priority?: string; page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<SlaGrievanceListResponse> {
  const qs = new URLSearchParams()
  if (params.sla_status) qs.set('sla_status', params.sla_status)
  if (params.priority) qs.set('priority', params.priority)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet<SlaGrievanceListResponse>(q ? `/api/v1/department/sla?${q}` : '/api/v1/department/sla', signal)
}

export async function fetchDepartmentActivity(
  signal?: AbortSignal,
): Promise<{ department_id: string; items: AuditEvent[]; total: number }> {
  return apiGet<{ department_id: string; items: AuditEvent[]; total: number }>('/api/v1/department/activity', signal)
}
