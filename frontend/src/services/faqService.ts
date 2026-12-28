import { apiPost } from './apiClient'

export type FaqLanguageChoice = 'auto' | 'en' | 'hi' | 'mr'
export type FaqResolvedLanguage = 'en' | 'hi' | 'mr'

export interface FaqAskRequest {
  question: string
  language: FaqLanguageChoice
}

export interface FaqAskResponse {
  answer: string
  detected_language: FaqResolvedLanguage
  matched_faq_ids: string[]
  suggested_questions: string[]
  source: 'groq_grounded' | 'predefined_fallback' | 'out_of_scope'
  used_groq: boolean
}

export async function askHomepageFaq(
  payload: FaqAskRequest,
  signal?: AbortSignal,
): Promise<FaqAskResponse> {
  return apiPost<FaqAskResponse, FaqAskRequest>('/api/v1/faq/ask', payload, signal)
}
