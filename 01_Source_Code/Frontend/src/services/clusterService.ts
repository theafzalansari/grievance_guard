import { apiGet, apiPatch, apiPost } from './apiClient'

export type ClusterStatus = 'active' | 'monitoring' | 'resolved' | 'archived'

export interface IncidentCluster {
  cluster_id: string
  title: string
  summary: string
  grievance_ids: string[]
  grievance_count: number
  category_id: string | null
  category: string
  location: {
    district: string
    taluka: string | null
    village_or_city: string | null
  }
  average_similarity: number
  status: ClusterStatus
  created_at: string
  updated_at: string
}

export interface IncidentClusterListResponse {
  items: IncidentCluster[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface ClusterDetectResponse {
  evaluated_grievances: number
  clusters_created: number
  clusters_updated: number
  clusters: IncidentCluster[]
}

export interface ClusterFilters {
  status?: ClusterStatus | ''
  category_id?: string
  district?: string
  search?: string
  page?: number
  page_size?: number
}

export async function fetchClusters(
  filters: ClusterFilters = {},
  signal?: AbortSignal,
): Promise<IncidentClusterListResponse> {
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.category_id?.trim()) params.set('category_id', filters.category_id.trim())
  if (filters.district?.trim()) params.set('district', filters.district.trim())
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.page) params.set('page', String(filters.page))
  if (filters.page_size) params.set('page_size', String(filters.page_size))
  const q = params.toString()
  return apiGet<IncidentClusterListResponse>(q ? `/api/v1/clusters?${q}` : '/api/v1/clusters', signal)
}

export async function fetchClusterById(
  clusterId: string,
  signal?: AbortSignal,
): Promise<IncidentCluster> {
  return apiGet<IncidentCluster>(`/api/v1/clusters/${encodeURIComponent(clusterId)}`, signal)
}

export async function runClusterDetection(
  minSimilarity?: number,
  signal?: AbortSignal,
): Promise<ClusterDetectResponse> {
  return apiPost<ClusterDetectResponse, { min_similarity?: number }>(
    '/api/v1/clusters/detect',
    minSimilarity !== undefined ? { min_similarity: minSimilarity } : {},
    signal,
  )
}

export async function updateClusterStatus(
  clusterId: string,
  status: ClusterStatus,
  signal?: AbortSignal,
): Promise<IncidentCluster> {
  return apiPatch<IncidentCluster, { status: ClusterStatus }>(
    `/api/v1/clusters/${encodeURIComponent(clusterId)}`,
    { status },
    signal,
  )
}
