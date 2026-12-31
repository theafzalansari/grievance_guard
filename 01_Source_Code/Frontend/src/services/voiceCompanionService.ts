import { apiPost, apiPostBinary, apiPostForBlob } from './apiClient'
import type { Grievance, GrievanceLanguage } from './grievanceService'

export type VoiceIntent =
  | 'submit_grievance'
  | 'track_grievance'
  | 'check_grievance_status'
  | 'explain_process'
  | 'identify_department'
  | 'provide_missing_information'
  | 'general_help'

export interface VoiceTranscribeResponse {
  transcript: string
  detected_language: GrievanceLanguage
  confidence: number
  duration_seconds: number
  provider: 'groq'
  model: string
}

export interface VoiceDraftSummary {
  title?: string | null
  description?: string | null
  language: GrievanceLanguage
  category_id?: string | null
  category?: string | null
  subcategory?: string | null
  department_id?: string | null
  department_name?: string | null
  district?: string | null
  taluka?: string | null
  village_or_city?: string | null
  missing_fields: string[]
  ready_for_confirmation: boolean
  policy_requires_human_review?: boolean | null
  policy_warnings: string[]
}

export interface VoiceChatResponse {
  session_id: string
  intent: VoiceIntent
  assistant_reply: string
  language: GrievanceLanguage
  draft?: VoiceDraftSummary | null
  grievance_status?: Record<string, unknown> | null
  department_info?: Record<string, unknown> | null
  requires_confirmation: boolean
}

export interface VoiceConfirmSubmitPayload {
  session_id: string
  title: string
  description: string
  language: GrievanceLanguage
  category_id: string
  subcategory?: string | null
  district: string
  taluka: string
  village_or_city: string
  confirm_submission: true
}

export async function transcribeVoiceCompanionAudio(
  wav: Blob,
  language?: GrievanceLanguage,
  signal?: AbortSignal,
): Promise<VoiceTranscribeResponse> {
  const query = language ? `?language=${encodeURIComponent(language)}` : ''
  return apiPostBinary<VoiceTranscribeResponse>(
    `/api/v1/voice-companion/transcribe${query}`,
    wav,
    { contentType: 'audio/wav', timeoutMs: 45000, signal },
  )
}

export async function sendVoiceCompanionChat(
  payload: { session_id?: string | null; message: string; language: GrievanceLanguage },
  signal?: AbortSignal,
): Promise<VoiceChatResponse> {
  return apiPost<VoiceChatResponse, typeof payload>(
    '/api/v1/voice-companion/chat',
    payload,
    signal,
    30000,
  )
}

export async function confirmVoiceCompanionSubmit(
  payload: VoiceConfirmSubmitPayload,
  signal?: AbortSignal,
): Promise<Grievance> {
  return apiPost<Grievance, VoiceConfirmSubmitPayload>(
    '/api/v1/voice-companion/confirm-submit',
    payload,
    signal,
    30000,
  )
}

export async function synthesizeVoiceCompanionTts(
  payload: { text: string; language: GrievanceLanguage },
  signal?: AbortSignal,
): Promise<Blob> {
  return apiPostForBlob('/api/v1/voice-companion/tts', payload, signal, 25000)
}
