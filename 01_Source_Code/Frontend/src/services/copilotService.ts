import { apiDelete, apiGet, apiPost } from './apiClient'

export type CopilotLanguageOption = 'auto' | 'English' | 'Hindi' | 'Marathi'
export type CopilotRole = 'officer' | 'department_user' | 'admin'

export interface CopilotReference {
  type: 'grievance' | 'historical_case' | 'cluster' | 'sla' | 'department'
  id: string
  label: string
  status?: string | null
  route?: string | null
}

export interface CopilotChatRequest {
  message: string
  conversation_id?: string | null
  language?: CopilotLanguageOption
  grievance_id?: string | null
}

export interface CopilotChatResponse {
  conversation_id: string
  response: string
  detected_language: 'English' | 'Hindi' | 'Marathi'
  role: CopilotRole
  references: CopilotReference[]
  structured_summary?: Record<string, unknown> | null
  recommendations: string[]
  draft_response?: string | null
  tool_calls: string[]
  metadata: Record<string, unknown>
}

export interface CopilotSuggestionItem {
  id: string
  label: string
  prompt: string
  category: string
}

export interface CopilotSuggestionsResponse {
  role: CopilotRole
  suggestions: CopilotSuggestionItem[]
}

export interface CopilotDeleteResponse {
  conversation_id: string
  deleted: boolean
}

export function sendCopilotMessage(
  payload: CopilotChatRequest,
  signal?: AbortSignal,
): Promise<CopilotChatResponse> {
  return apiPost<CopilotChatResponse, CopilotChatRequest>(
    '/api/v1/copilot/chat',
    payload,
    signal,
    35000,
  )
}

export function fetchCopilotSuggestions(signal?: AbortSignal): Promise<CopilotSuggestionsResponse> {
  return apiGet<CopilotSuggestionsResponse>('/api/v1/copilot/suggestions', signal)
}

export function deleteCopilotConversation(
  conversationId: string,
  signal?: AbortSignal,
): Promise<CopilotDeleteResponse> {
  return apiDelete<CopilotDeleteResponse>(
    `/api/v1/copilot/conversations/${encodeURIComponent(conversationId)}`,
    signal,
  )
}
