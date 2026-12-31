import { apiGet, apiPatch } from './apiClient'
import type { UserRole } from './authService'

export type NotificationEventType =
  | 'GRIEVANCE_SUBMITTED'
  | 'DEPARTMENT_ASSIGNED'
  | 'GRIEVANCE_ESCALATED'
  | 'SLA_AT_RISK'
  | 'SLA_BREACHED'
  | 'RESOLUTION_PROPOSED'
  | 'GRIEVANCE_REOPENED'
  | 'NEW_GRIEVANCE_ASSIGNED'

export interface NotificationItem {
  notification_id: string
  recipient_user_id: string
  recipient_role: UserRole
  grievance_id: string
  event_type: NotificationEventType
  title: string
  message: string
  created_at: string
  read_at?: string | null
  is_read: boolean
  action_url: string
  metadata: Record<string, unknown>
  email_delivery_status: 'pending' | 'sent' | 'failed' | 'not_applicable'
}

export interface NotificationListResponse {
  items: NotificationItem[]
  total: number
  unread_count: number
  page: number
  page_size: number
  total_pages: number
}

export interface UnreadCountResponse {
  unread_count: number
}

export async function fetchNotifications(
  params?: { unreadOnly?: boolean; page?: number; pageSize?: number },
  signal?: AbortSignal,
): Promise<NotificationListResponse> {
  const query = new URLSearchParams()
  if (params?.unreadOnly) query.set('unread_only', 'true')
  if (params?.page) query.set('page', String(params.page))
  if (params?.pageSize) query.set('page_size', String(params.pageSize))
  const qs = query.toString()
  return apiGet<NotificationListResponse>(`/api/v1/notifications${qs ? `?${qs}` : ''}`, signal)
}

export async function fetchUnreadNotificationCount(
  signal?: AbortSignal,
): Promise<UnreadCountResponse> {
  return apiGet<UnreadCountResponse>('/api/v1/notifications/unread-count', signal)
}

export async function markNotificationRead(
  notificationId: string,
  signal?: AbortSignal,
): Promise<NotificationItem> {
  return apiPatch<NotificationItem, Record<string, never>>(
    `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`,
    {},
    signal,
  )
}

export async function markAllNotificationsRead(
  signal?: AbortSignal,
): Promise<{ updated_count: number }> {
  return apiPatch<{ updated_count: number }, Record<string, never>>(
    '/api/v1/notifications/read-all',
    {},
    signal,
  )
}
