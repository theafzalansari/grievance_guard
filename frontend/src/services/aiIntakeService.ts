import { apiPost } from './apiClient'
import type { GrievanceLanguage } from './grievanceService'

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

export interface IntakeAnalyzeResponse {
  success: boolean
  original_text: string
  detected_language: GrievanceLanguage
  summary: string
  extracted_fields: ExtractedGrievanceFields
  relevant_entities: string[]
  missing_information: string[]
  clarification_questions: string[]
  confidence: ConfidenceLevel
  explanation: string
  requires_human_review: boolean
  is_sensitive_category: boolean
  identity_hiding_required: boolean
  policy_evaluation?: PolicyEvaluationResult
}

export async function analyzeComplaintWithAI(
  payload: IntakeAnalyzeRequest,
  signal?: AbortSignal,
): Promise<IntakeAnalyzeResponse> {
  return apiPost<IntakeAnalyzeResponse, IntakeAnalyzeRequest>(
    '/api/v1/ai/intake/analyze',
    payload,
    signal,
  )
}
