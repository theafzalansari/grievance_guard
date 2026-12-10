import { apiGet } from './apiClient'

export interface HealthStatus {
  status: string
  service: string
  version: string
  environment: string
  timestamp: string
}

export async function fetchHealthStatus(signal?: AbortSignal): Promise<HealthStatus> {
  return apiGet<HealthStatus>('/api/v1/health', signal)
}
