import { apiGet, apiPatch, apiPost } from './apiClient'
import type { GrievanceAttachment } from './imageAttachment'

export type { GrievanceAttachment } from './imageAttachment'

export type GrievanceLanguage = 'Marathi' | 'Hindi' | 'English'
export type GrievanceStatus =
  | 'submitted'
  | 'triaged'
  | 'in_review'
  | 'escalated'
  | 'pending_citizen_confirmation'
  | 'reopened'
  | 'resolved'
  | 'closed'
export type GrievanceUrgency = 'low' | 'medium' | 'high' | 'critical'
export type GrievanceSeverity = 'low' | 'medium' | 'high' | 'critical'

export interface GrievanceLocation {
  district: string
  taluka: string
  village_or_city: string
}

export interface DuplicateCandidate {
  grievance_id: string
  similarity_score: number
  source: string
  title?: string | null
  category?: string | null
  status?: string | null
}

export interface Grievance {
  grievance_id: string
  title: string
  description: string
  complaint_text?: string | null
  attachments?: GrievanceAttachment[]
  language: GrievanceLanguage
  category_id?: string | null
  category: string
  subcategory?: string | null
  department_id?: string | null
  location: GrievanceLocation
  urgency: GrievanceUrgency
  severity: GrievanceSeverity
  priority?: 'low' | 'medium' | 'high' | 'critical'
  affected_population: number | null
  assigned_department: string | null
  status: GrievanceStatus
  requires_human_review?: boolean
  routing_decision?: string | null
  is_sensitive: boolean
  identity_hiding_required: boolean
  auto_resolution_allowed: boolean
  potential_duplicates?: DuplicateCandidate[]
  submitted_by_user_id?: string | null
  assigned_staff_user_id?: string | null
  resolution_note?: string | null
  resolution_proposed_by_name?: string | null
  resolution_proposed_at?: string | null
  resolution_attachments?: GrievanceAttachment[]
  resolution_history?: Array<{
    attempt_number: number
    proposed_by_name?: string | null
    proposed_by_role?: string | null
    remarks: string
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
  escalation_reason?: string | null
  submission_date?: string
  created_at: string
  updated_at: string
}

export interface GrievanceListResponse {
  items: Grievance[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface GrievanceCreatePayload {
  title: string
  description: string
  complaint_text?: string | null
  attachments?: GrievanceAttachment[]
  language: GrievanceLanguage
  category_id?: string | null
  category?: string | null
  subcategory?: string | null
  location: GrievanceLocation
  urgency?: GrievanceUrgency
  severity?: GrievanceSeverity
  affected_population?: number | null
  department_id?: string | null
  assigned_department?: string | null
  analysis_token?: string | null
  is_sensitive?: boolean
  identity_hiding_required?: boolean
  auto_resolution_allowed?: boolean
}

export interface GrievanceFilters {
  search?: string
  status?: GrievanceStatus | ''
  category?: string
  department?: string
  priority?: 'low' | 'medium' | 'high' | 'critical' | ''
  language?: GrievanceLanguage | ''
  page?: number
  page_size?: number
}

export async function fetchGrievances(
  filters: GrievanceFilters = {},
  signal?: AbortSignal,
): Promise<GrievanceListResponse> {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.status) params.set('status', filters.status)
  if (filters.category?.trim()) params.set('category', filters.category.trim())
  if (filters.department?.trim()) params.set('department', filters.department.trim())
  if (filters.priority) params.set('priority', filters.priority)
  if (filters.language) params.set('language', filters.language)
  if (filters.page) params.set('page', String(filters.page))
  if (filters.page_size) params.set('page_size', String(filters.page_size))

  const query = params.toString()
  const path = query ? `/api/v1/grievances?${query}` : '/api/v1/grievances'
  return apiGet<GrievanceListResponse>(path, signal)
}

export async function fetchGrievanceById(
  grievanceId: string,
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiGet<Grievance>(`/api/v1/grievances/${encodeURIComponent(grievanceId)}`, signal)
}

export async function createGrievance(
  payload: GrievanceCreatePayload,
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, GrievanceCreatePayload>('/api/v1/grievances', payload, signal)
}

export async function updateGrievanceStatus(
  grievanceId: string,
  status: GrievanceStatus,
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPatch<Grievance, { status: GrievanceStatus }>(
    `/api/v1/grievances/${encodeURIComponent(grievanceId)}/status`,
    { status },
    signal,
  )
}

export async function proposeGrievanceResolution(
  grievanceId: string,
  payload: { resolution_remarks: string; attachments?: GrievanceAttachment[] },
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, typeof payload>(
    `/api/v1/grievances/${encodeURIComponent(grievanceId)}/propose-resolution`,
    payload,
    signal,
  )
}
