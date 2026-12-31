import { apiPostBinary } from './apiClient'
import type { GrievanceLanguage } from './grievanceService'

export const MAX_COMPLAINT_CHARS = 5000
export const MAX_RECORDING_SECONDS = 90
const TRANSCRIBE_TIMEOUT_MS = 60000

export interface TranscribeResponse {
  success: boolean
  transcript: string
  detected_language: GrievanceLanguage | null
  duration_seconds: number
  requires_user_review: boolean
}

/** Send a 16 kHz mono WAV recording for transcription. Never creates a grievance. */
export async function transcribeAudio(
  wav: Blob,
  language?: GrievanceLanguage,
  signal?: AbortSignal,
): Promise<TranscribeResponse> {
  const query = language ? `?language=${encodeURIComponent(language)}` : ''
  return apiPostBinary<TranscribeResponse>(`/api/v1/ai/intake/transcribe${query}`, wav, {
    contentType: 'audio/wav',
    timeoutMs: TRANSCRIBE_TIMEOUT_MS,
    signal,
  })
}

/** Append a dictated transcript to existing draft text, clamped to the complaint limit. */
export function appendTranscript(existing: string, transcript: string): string {
  const base = existing.trim()
  const addition = transcript.trim()
  if (!addition) return existing
  const joined = base ? `${base} ${addition}` : addition
  return joined.slice(0, MAX_COMPLAINT_CHARS)
}
