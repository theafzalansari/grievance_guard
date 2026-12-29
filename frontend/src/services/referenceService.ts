import { apiGet } from './apiClient'

export interface CategoryReference {
  category_id: string
  category: string
  subcategory: string
  responsible_department_id: string
  responsible_department: string
  default_assignee: string
  sla_days: number
  sensitive: boolean
  identity_hiding: boolean
  default_priority: string
  auto_resolution_allowed: boolean
  policy_note: string | null
}

export interface CategoryListResponse {
  items: CategoryReference[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface DepartmentDirectoryItem {
  department_id: string
  department_name: string
  service_scope: string
  jurisdiction_type: string
  jurisdiction_mapping: string
  notes: string | null
}

export interface DepartmentDirectoryListResponse {
  items: DepartmentDirectoryItem[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export async function fetchCategories(signal?: AbortSignal): Promise<CategoryListResponse> {
  const { categories } = await apiGet<{ categories: CategoryReference[] }>('/api/v1/live-policy/categories', signal)
  return { items: categories, total: categories.length, page: 1, page_size: 100, total_pages: 1 }
}

export async function fetchDepartments(
  signal?: AbortSignal,
): Promise<DepartmentDirectoryListResponse> {
  return apiGet<DepartmentDirectoryListResponse>('/api/v1/departments?page=1&page_size=100', signal)
}
