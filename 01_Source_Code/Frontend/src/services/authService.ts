import { apiGet, apiPatch, apiPost } from './apiClient'

export type UserRole = 'citizen' | 'officer' | 'department_user' | 'admin'

export interface UserProfile {
  user_id: string
  full_name: string
  email: string
  phone?: string | null
  role: UserRole
  department_id?: string | null
  department_name?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface AuthResponse {
  authenticated: boolean
  user: UserProfile
}

export interface RegisterPayload {
  full_name: string
  email: string
  password: string
  phone?: string | null
}

export type PortalType = 'citizen' | 'staff' | 'admin'

export interface LoginPayload {
  email: string
  password: string
  portal?: PortalType
}

export interface UpdateProfilePayload {
  full_name?: string
  phone?: string | null
}

export interface AdminCreateUserPayload {
  full_name: string
  email: string
  password: string
  role: UserRole
  department_id?: string | null
  phone?: string | null
  is_active?: boolean
}

export interface AdminUpdateUserPayload {
  full_name?: string
  role?: UserRole
  department_id?: string | null
  is_active?: boolean
}

export interface AdminUserListResponse {
  items: UserProfile[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export function getDefaultRouteForRole(role: UserRole): string {
  switch (role) {
    case 'citizen':
      return '/citizen/overview'
    case 'department_user':
      return '/department/overview'
    case 'officer':
    case 'admin':
      return '/app/overview'
  }
}

export interface RegisterInitiateResponse {
  status: 'otp_required'
  email: string
  expires_in_seconds: number
  resend_cooldown_seconds: number
  message: string
}

export interface RegisterResendOtpResponse {
  email: string
  expires_in_seconds: number
  resend_cooldown_seconds: number
  resends_remaining: number
  message: string
}

export async function registerCitizen(payload: RegisterPayload): Promise<AuthResponse> {
  return apiPost<AuthResponse, RegisterPayload>('/api/v1/auth/register', payload)
}

export async function initiateCitizenRegistration(
  payload: RegisterPayload,
): Promise<RegisterInitiateResponse> {
  return apiPost<RegisterInitiateResponse, RegisterPayload>('/api/v1/auth/register/initiate', payload)
}

export async function verifyCitizenRegistrationOtp(payload: {
  email: string
  otp: string
}): Promise<AuthResponse> {
  return apiPost<AuthResponse, { email: string; otp: string }>('/api/v1/auth/register/verify', payload)
}

export async function resendCitizenRegistrationOtp(payload: {
  email: string
}): Promise<RegisterResendOtpResponse> {
  return apiPost<RegisterResendOtpResponse, { email: string }>('/api/v1/auth/register/resend', payload)
}

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  return apiPost<AuthResponse, LoginPayload>('/api/v1/auth/login', payload)
}

export async function logoutUser(): Promise<{ logged_out: boolean }> {
  return apiPost<{ logged_out: boolean }, Record<string, never>>('/api/v1/auth/logout', {})
}

export async function refreshSession(): Promise<AuthResponse> {
  return apiPost<AuthResponse, Record<string, never>>('/api/v1/auth/refresh', {})
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<UserProfile> {
  return apiGet<UserProfile>('/api/v1/auth/me', signal)
}

export async function updateCurrentProfile(payload: UpdateProfilePayload): Promise<UserProfile> {
  return apiPatch<UserProfile, UpdateProfilePayload>('/api/v1/auth/me', payload)
}

export async function fetchAdminUsers(
  params: { role?: UserRole | ''; department_id?: string; page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<AdminUserListResponse> {
  const qs = new URLSearchParams()
  if (params.role) qs.set('role', params.role)
  if (params.department_id) qs.set('department_id', params.department_id)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  const q = qs.toString()
  return apiGet<AdminUserListResponse>(q ? `/api/v1/admin/users?${q}` : '/api/v1/admin/users', signal)
}

export async function createAdminUser(payload: AdminCreateUserPayload): Promise<UserProfile> {
  return apiPost<UserProfile, AdminCreateUserPayload>('/api/v1/admin/users', payload)
}

export async function updateAdminUser(
  userId: string,
  payload: AdminUpdateUserPayload,
): Promise<UserProfile> {
  return apiPatch<UserProfile, AdminUpdateUserPayload>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}`,
    payload,
  )
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return apiPost<{ message: string }, { email: string }>('/api/v1/auth/forgot-password', { email })
}

export async function confirmPasswordReset(
  token: string,
  new_password: string,
): Promise<{ message: string }> {
  return apiPost<{ message: string }, { token: string; new_password: string }>(
    '/api/v1/auth/reset-password',
    { token, new_password },
  )
}
