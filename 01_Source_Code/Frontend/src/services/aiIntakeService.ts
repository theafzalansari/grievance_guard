import { apiPost } from './apiClient'
import type { GrievanceLanguage, GrievanceStatus } from './grievanceService'

export type ConfidenceLevel = 'high' | 'medium' | 'low'
export type PolicyStatus = 'permitted_for_routing' | 'requires_review' | 'blocked_missing_policy'
export type ReviewPriority = 'standard' | 'elevated' | 'high' | 'critical'

export interface PolicyEvaluationResult {
  policy_status: PolicyStatus
  requires_human_review: boolean
  is_sensitive: boolean
  identity_hiding_required: boolean
  auto_resolution_allowed: boolean
  policy_reasons: string[]
  applied_rules: string[]
  review_priority: ReviewPriority
  category_id: string | null
}

export interface IntakeAnalyzeRequest {
  text: string
  language?: GrievanceLanguage
}

export interface ExtractedLocation {
  district: string | null
  taluka: string | null
  village_or_city: string | null
}

export interface ExtractedGrievanceFields {
  title: string
  description: string
  category_id: string | null
  category: string | null
  subcategory: string | null
  department_id: string | null
  assigned_department: string | null
  location: ExtractedLocation
}

const AI_INTAKE_TIMEOUT_MS = 12000

export interface NearbyIncidentSuggestion {
  cluster_id: string
  category: string
  district: string
  taluka: string
  similarity_score?: number
  summary?: string
  department?: string
  reported_at?: string
  related_count?: number
  status: 'active' | 'monitoring'
}

export interface IntakeAnalyzeResponse {
  success: boolean
  original_text: string
  relevance_status?: 'relevant' | 'irrelevant' | 'unclear'
  detected_language: GrievanceLanguage | null
  summary: string
  extracted_fields: ExtractedGrievanceFields
  relevant_entities: string[]
  missing_information: string[]
  requires_clarification?: boolean
  clarification_questions: string[]
  confidence: ConfidenceLevel
  explanation: string
  requires_human_review: boolean
  is_sensitive_category: boolean
  identity_hiding_required: boolean
  routing_decision?: string | null
  recommended_status?: GrievanceStatus | null
  analysis_token?: string | null
  policy_evaluation?: PolicyEvaluationResult
  nearby_incident?: NearbyIncidentSuggestion | null
}

export async function analyzeComplaintWithAI(
  payload: IntakeAnalyzeRequest,
  signal?: AbortSignal,
): Promise<IntakeAnalyzeResponse> {
  return apiPost<IntakeAnalyzeResponse, IntakeAnalyzeRequest>(
    '/api/v1/ai/intake/analyze',
    payload,
    signal,
    AI_INTAKE_TIMEOUT_MS,
  )
}


interface NearbyReview {
  title: string
  description: string
  category_id: string
  location: { district: string; taluka: string; village_or_city: string }
}

export function checkNearbyForReview(body: NearbyReview, signal: AbortSignal) {
  return apiPost<NearbyIncidentSuggestion | null, NearbyReview>(
    '/api/v1/grievances/nearby', body, signal, 5000,
  )
}
