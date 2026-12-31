import { apiGet } from './apiClient'

export type AuditActorType = 'AI_SYSTEM' | 'system' | 'officer' | 'citizen'

export interface AuditEvent {
  event_id: string
  event_type: string
  actor_type: AuditActorType
  actor_id: string | null
  entity_type: string
  entity_id: string
  timestamp: string
  metadata: Record<string, unknown>
  correlation_id: string | null
}

export interface AuditLogListResponse {
  items: AuditEvent[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface AuditLogSummary {
  total_events: number
  by_event_type: Record<string, number>
  by_actor_type: Record<string, number>
  latest_event_at: string | null
}

export interface AuditFilters {
  event_type?: string
  actor_type?: AuditActorType | ''
  entity_type?: string
  entity_id?: string
  page?: number
  page_size?: number
}

export async function fetchAuditSummary(signal?: AbortSignal): Promise<AuditLogSummary> {
  return apiGet<AuditLogSummary>('/api/v1/audit-logs/summary', signal)
}

export async function fetchAuditLogs(
  filters: AuditFilters = {},
  signal?: AbortSignal,
): Promise<AuditLogListResponse> {
  const params = new URLSearchParams()
  if (filters.event_type?.trim()) params.set('event_type', filters.event_type.trim())
  if (filters.actor_type) params.set('actor_type', filters.actor_type)
  if (filters.entity_type?.trim()) params.set('entity_type', filters.entity_type.trim())
  if (filters.entity_id?.trim()) params.set('entity_id', filters.entity_id.trim())
  if (filters.page) params.set('page', String(filters.page))
  if (filters.page_size) params.set('page_size', String(filters.page_size))
  const q = params.toString()
  return apiGet<AuditLogListResponse>(q ? `/api/v1/audit-logs?${q}` : '/api/v1/audit-logs', signal)
}

export async function fetchAuditEventById(
  eventId: string,
  signal?: AbortSignal,
): Promise<AuditEvent> {
  return apiGet<AuditEvent>(`/api/v1/audit-logs/${encodeURIComponent(eventId)}`, signal)
}
