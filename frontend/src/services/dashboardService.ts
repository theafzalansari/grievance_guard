import { apiGet } from './apiClient'
import type { Grievance } from './grievanceService'

export interface ReferenceCounts {
  categories: number
  department_directory: number
  grievance_history: number
}

export interface DashboardSummary {
  total_grievances: number
  pending_review: number
  sla_at_risk: number
  resolved: number
  department_grievance_counts: Record<string, number>
  recent_grievances: Grievance[]
  reference_counts: ReferenceCounts
}

export async function fetchDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
  return apiGet<DashboardSummary>('/api/v1/dashboard/summary', signal)
}
