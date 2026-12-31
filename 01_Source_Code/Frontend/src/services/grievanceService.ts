import { apiGet, apiPatch, apiPost, apiPostFormData } from './apiClient'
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
export type ImageCheckLikelihood = 'high' | 'medium' | 'low' | 'uncertain'
export type ImageCheckStatus = 'completed' | 'skipped' | 'unavailable'
export type AIImageDetectionStatus = 'completed' | 'skipped' | 'unavailable'
export type AIImageDetectionVerdict = 'suspicious' | 'no_strong_signals' | 'uncertain'

export type EvidenceMediaType = 'image' | 'video'
export type EvidenceCaptureSource = 'live_camera' | 'gallery_upload'

export interface EvidenceCameraChecks {
  format_valid: boolean
  has_camera_make_model: boolean
  has_camera_settings: boolean
  has_capture_time: boolean
  within_age_limit: boolean
  no_editing_software: boolean
  not_duplicate: boolean
}

export interface EvidenceIntegrityReport {
  status?: 'verified_camera' | 'rejected'
  is_real_camera?: boolean
  captured_at?: string | null
  uploaded_at?: string
  camera_make?: string | null
  camera_model?: string | null
  is_duplicate?: boolean
  checks?: EvidenceCameraChecks
  reasons?: string[]
  trust_level: 'high' | 'medium' | 'suspicious' | 'low'
  trust_score: number
  age_hours: number | null
  max_age_hours: number
  original_time: string | null
  modified_time: string | null
  server_received_at: string
  source_flags: string[]
  phash: string
  sha256: string
  recycled_match: boolean
  capture_source: EvidenceCaptureSource
  max_age_policy?: {
    auto_approval_blocked?: boolean
    review_label?: string | null
  }
}

export interface EvidencePrecheckResponse {
  status: 'verified_camera' | 'rejected'
  is_real_camera: boolean
  captured_at: string | null
  uploaded_at: string
  camera_make?: string | null
  camera_model?: string | null
  is_duplicate: boolean
  checks: EvidenceCameraChecks
  reasons: string[]
}

export interface EvidenceMediaItem {
  evidence_id: string
  storage_path: string
  storage_backend: 'supabase'
  original_filename: string
  mime_type: string
  size_bytes: number
  evidence_type: EvidenceMediaType
  duration_seconds?: number | null
  sha256?: string | null
  integrity_report?: EvidenceIntegrityReport | null
  uploaded_at: string
}

export interface EvidenceSignedUrlItem {
  evidence_id: string
  source: 'complaint' | 'resolution'
  evidence_type: EvidenceMediaType
  mime_type: string
  original_filename: string
  size_bytes: number
  duration_seconds?: number | null
  signed_url: string
  expires_in_seconds: number
}

export interface EvidenceSignedUrlsResponse {
  grievance_id: string
  items: EvidenceSignedUrlItem[]
  generated_at: string
}

export interface AIImageDetectionItem {
  attachment_id: string
  filename: string
  source: 'complaint' | 'resolution'
  image_hash?: string | null
  status: AIImageDetectionStatus
  verdict: AIImageDetectionVerdict
  reasoning: string
  disclaimer: string
  error_code?: string | null
  checked_at?: string | null
}

export interface AIImageDetectionResponse {
  grievance_id: string
  feature_enabled: boolean
  screening_skipped_for_privacy: boolean
  disclaimer: string
  metadata_provenance_note: string
  complaint_images: AIImageDetectionItem[]
  resolution_images: AIImageDetectionItem[]
  generated_at: string
}

export interface ResolutionImageCheck {
  status: ImageCheckStatus
  same_location_likelihood: ImageCheckLikelihood
  apparent_fix_likelihood: ImageCheckLikelihood
  reasoning: string
  disclaimer: string
  before_count: number
  after_count: number
  image_pair_hash?: string | null
  error_code?: string | null
  checked_at?: string | null
}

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

export interface LinkedIncidentSummary {
  cluster_id: string
  category: string
  district: string
  taluka?: string | null
  status: 'active' | 'monitoring' | 'resolved' | 'archived'
  affected_grievances_count: number
  progress_summary: string
  updated_at: string
}

export interface Grievance {
  grievance_id: string
  title: string
  description: string
  complaint_text?: string | null
  attachments?: GrievanceAttachment[]
  complaint_evidence?: EvidenceMediaItem[]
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
  identity_protected?: boolean
  identity_hiding_required: boolean
  auto_resolution_allowed: boolean
  potential_duplicates?: DuplicateCandidate[]
  followed_cluster_id?: string | null
  follow_cluster_status?: 'linked' | 'failed' | null
  follow_cluster_message?: string | null
  linked_incident?: LinkedIncidentSummary | null
  submitted_by_user_id?: string | null
  assigned_staff_user_id?: string | null
  assignment_history?: Array<Record<string, unknown>>
  resolution_note?: string | null
  resolution_proposed_by_name?: string | null
  resolution_proposed_at?: string | null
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
  escalation_reason?: string | null
  priority_score?: number | null
  priority_band?: 'low' | 'medium' | 'high' | 'critical' | null
  priority_explanation?: {
    severity_input?: string | null
    severity_score: number
    severity_reason: string
    urgency_input?: string | null
    urgency_score: number
    urgency_reason: string
    affected_population_input?: number | null
    affected_population_score: number
    affected_population_reason: string
    priority_score: number
    priority_band: 'low' | 'medium' | 'high' | 'critical'
    explanation_text: string
    calculation_version: string
    calculated_at: string
    has_missing_or_estimated_inputs: boolean
    missing_or_estimated_fields?: string[]
  } | null
  sla_prediction?: {
    risk_classification: 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'RESOLVED'
    predicted_duration_hours?: number | null
    predicted_completion_date?: string | null
    predicted_remaining_hours?: number | null
    historical_median_hours?: number | null
    historical_sample_count?: number
    historical_ratio_to_sla?: number | null
    prediction_grouping_level?: string | null
    prediction_confidence?: 'high' | 'medium' | 'low' | null
    risk_explanation?: string | null
    model_version?: string | null
    evaluated_at?: string | null
  } | null
  latest_sla_alert_at?: string | null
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
  identity_protected?: boolean
  title: string
  description: string
  complaint_text?: string | null
  attachments?: GrievanceAttachment[]
  complaint_evidence?: EvidenceMediaItem[]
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
  issue_pin?: import("./gisService").IssuePin
  file_independently?: boolean
  follow_cluster_id?: string | null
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
  taluka?: string
  sla_risk?: 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | ''
  sort_by?: 'created_at' | 'priority_score' | ''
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
  if (filters.taluka?.trim()) params.set('taluka', filters.taluka.trim())
  if (filters.sla_risk) params.set('sla_risk', filters.sla_risk)
  if (filters.sort_by) params.set('sort_by', filters.sort_by)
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
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, GrievanceCreatePayload>(
    '/api/v1/grievances', payload, signal, undefined, idempotencyKey,
  )
}

export async function precheckEvidencePhoto(
  file: File,
  signal?: AbortSignal,
  captureSource: EvidenceCaptureSource = 'gallery_upload',
): Promise<EvidencePrecheckResponse> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('capture_source', captureSource)
  return apiPostFormData<EvidencePrecheckResponse>(
    '/api/v1/grievances/evidence/precheck',
    formData,
    { signal, timeoutMs: 30000 },
  )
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

export interface AssignableStaffMember {
  user_id: string
  full_name: string
  email: string
  role: string
  department_id: string | null
  department_name: string | null
}

export async function fetchAssignableStaff(
  departmentId?: string,
  signal?: AbortSignal,
): Promise<{ items: AssignableStaffMember[]; total: number }> {
  const q = departmentId ? `?department_id=${encodeURIComponent(departmentId)}` : ''
  return apiGet<{ items: AssignableStaffMember[]; total: number }>(
    `/api/v1/grievances/assignable-staff${q}`,
    signal,
  )
}

export async function assignOfficerGrievance(
  grievanceId: string,
  payload: { department_id: string; assigned_staff_user_id?: string | null; reason?: string | null },
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, typeof payload>(
    `/api/v1/grievances/${encodeURIComponent(grievanceId)}/assign`,
    payload,
    signal,
  )
}

export async function createGrievanceWithEvidence(
  payload: GrievanceCreatePayload,
  files: { images?: File[]; video?: File | null; captureSources?: EvidenceCaptureSource[] },
  options: { idempotencyKey: string; signal?: AbortSignal; onProgress?: (percent: number) => void },
): Promise<Grievance> {
  const formData = new FormData()
  formData.append('payload_json', JSON.stringify(payload))
  for (const [index, img] of (files.images ?? []).entries()) {
    formData.append('images', img)
    formData.append('capture_source', files.captureSources?.[index] ?? 'gallery_upload')
  }
  if (files.video) {
    formData.append('video', files.video)
  }
  return apiPostFormData<Grievance>('/api/v1/grievances/with-evidence', formData, {
    idempotencyKey: options.idempotencyKey,
    signal: options.signal,
    onProgress: options.onProgress,
  })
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

export async function proposeGrievanceResolutionWithEvidence(
  grievanceId: string,
  payload: {
    resolution_remarks: string
    images?: File[]
    video?: File | null
    captureSources?: EvidenceCaptureSource[]
  },
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
): Promise<Grievance> {
  const formData = new FormData()
  formData.append('resolution_remarks', payload.resolution_remarks)
  for (const [index, img] of (payload.images ?? []).entries()) {
    formData.append('images', img)
    formData.append('capture_source', payload.captureSources?.[index] ?? 'gallery_upload')
  }
  if (payload.video) {
    formData.append('video', payload.video)
  }
  return apiPostFormData<Grievance>(
    `/api/v1/grievances/${encodeURIComponent(grievanceId)}/propose-resolution/with-evidence`,
    formData,
    {
      signal: options.signal,
      onProgress: options.onProgress,
    },
  )
}

export async function fetchGrievanceEvidenceUrls(
  grievanceId: string,
  scope: 'grievances' | 'citizen' | 'department' = 'grievances',
  signal?: AbortSignal,
): Promise<EvidenceSignedUrlsResponse> {
  const basePath =
    scope === 'citizen'
      ? `/api/v1/citizen/grievances/${encodeURIComponent(grievanceId)}/evidence-urls`
      : scope === 'department'
        ? `/api/v1/department/grievances/${encodeURIComponent(grievanceId)}/evidence-urls`
        : `/api/v1/grievances/${encodeURIComponent(grievanceId)}/evidence-urls`
  return apiGet<EvidenceSignedUrlsResponse>(basePath, signal)
}

export async function fetchGrievanceImageDetection(
  grievanceId: string,
  signal?: AbortSignal,
): Promise<AIImageDetectionResponse> {
  return apiGet<AIImageDetectionResponse>(
    `/api/v1/grievances/${encodeURIComponent(grievanceId)}/image-detection`,
    signal,
  )
}
