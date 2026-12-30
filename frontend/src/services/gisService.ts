import { apiGet } from './apiClient'

export type GisVisualizationMode = 'open_cases' | 'priority_weighted' | 'recurrence'

export type IssuePin = { latitude: number; longitude: number }
export type ReportPin = IssuePin & {
  grievance_id: string; category: string; district: string; taluka: string; area: string; priority: string
}
export type AreaResult = IssuePin & { label: string; approximate?: boolean }
export const findAreas = (query: string, signal: AbortSignal) =>
  apiGet<AreaResult[]>('/api/v1/gis/areas?q=' + encodeURIComponent(query), signal)

export interface GisHotspotItem {
  cluster_id: string
  taluka: string
  district: string
  latitude: number
  longitude: number
  is_approximate: boolean
  location_precision_label: string
  category_id: string | null
  category: string
  department_ids: string[]
  cluster_status: string
  total_grievances: number
  open_grievances: number
  resolved_grievances: number
  priority_distribution: Record<string, number>
  sla_distribution: Record<string, number>
  priority_weight_score: number
  recurrence_count: number
  marker_weight: number
  latest_activity_at: string | null
  grievance_ids: string[]
}

export interface UnmappedHotspotItem {
  cluster_id: string
  taluka: string | null
  category: string
  total_grievances: number
  open_grievances: number
  grievance_ids: string[]
  reason: string
}

export interface GisHotspotListResponse {
  visualization_mode: GisVisualizationMode
  scope_role: string
  scoped_department_id: string | null
  summary: {
    total_hotspots: number
    mapped_hotspots: number
    unmapped_hotspots: number
    total_open_grievances: number
    total_resolved_grievances: number
  }
  report_pins?: ReportPin[]
  hotspots: GisHotspotItem[]
  unmapped_hotspots: UnmappedHotspotItem[]
}

export interface GisGrievanceSummary {
  grievance_id: string
  title: string
  category: string
  status: string
  priority: string
  priority_score: number | null
  sla_status: string | null
  assigned_department: string | null
  created_at: string
}

export interface GisHotspotDetailResponse {
  hotspot: GisHotspotItem
  grievances: GisGrievanceSummary[]
}

export async function fetchGisHotspots(
  params: {
    category?: string
    sla_status?: string
    priority?: string
    visualization_mode?: GisVisualizationMode
    department_id?: string
  } = {},
  signal?: AbortSignal,
): Promise<GisHotspotListResponse> {
  const qs = new URLSearchParams()
  if (params.category?.trim()) qs.set('category', params.category.trim())
  if (params.sla_status) qs.set('sla_status', params.sla_status)
  if (params.priority) qs.set('priority', params.priority)
  if (params.visualization_mode) qs.set('visualization_mode', params.visualization_mode)
  if (params.department_id) qs.set('department_id', params.department_id)
  const q = qs.toString()
  return apiGet<GisHotspotListResponse>(q ? `/api/v1/gis/hotspots?${q}` : '/api/v1/gis/hotspots', signal)
}

export async function fetchGisHotspotDetail(
  clusterId: string,
  signal?: AbortSignal,
): Promise<GisHotspotDetailResponse> {
  return apiGet<GisHotspotDetailResponse>(
    `/api/v1/gis/hotspots/${encodeURIComponent(clusterId)}`,
    signal,
  )
}
