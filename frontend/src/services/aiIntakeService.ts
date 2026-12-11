import { apiPost } from './apiClient'
import type { GrievanceLanguage } from './grievanceService'

export type ConfidenceLevel = 'high' | 'medium' | 'low'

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
