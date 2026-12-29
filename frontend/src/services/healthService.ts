import { apiGet } from './apiClient'

export interface DatabaseHealthStatus {
  connected: boolean
  status: 'connected' | 'disconnected'
  database: string
  error?: string | null
}

export interface AIHealthStatus {
  gemini_configured: boolean
  gemini_model: string
}

export interface HealthStatus {
  status: string
  service: string
  version: string
  environment: string
  timestamp: string
  database: DatabaseHealthStatus
  ai?: AIHealthStatus | null
  evidence_storage_enabled?: boolean
}

export async function fetchHealthStatus(signal?: AbortSignal): Promise<HealthStatus> {
  return apiGet<HealthStatus>('/api/v1/health', signal)
}
