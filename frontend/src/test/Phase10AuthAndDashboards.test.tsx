import { selectThemedOption } from './themedSelectHelpers'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import { AdminUsersPage } from '../pages/AdminUsersPage'
import { CitizenLoginPage } from '../pages/CitizenLoginPage'
import { CitizenOverviewPage } from '../pages/citizen/CitizenOverviewPage'
import { DepartmentOverviewPage } from '../pages/department/DepartmentOverviewPage'
import { LoginPage } from '../pages/LoginPage'
import { RegisterPage } from '../pages/RegisterPage'
import * as authService from '../services/authService'
import * as referenceService from '../services/referenceService'
import * as roleWorkspaceService from '../services/roleWorkspaceService'

describe('Phase 10 Authentication, RBAC & Role Dashboards', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('redirects unauthenticated users from protected citizen route to /citizen/login', async () => {
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))

    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/citizen/overview']}>
          <AuthProvider>
            <Routes>
              <Route path="/citizen/login" element={<CitizenLoginPage />} />
              <Route
                path="/citizen/overview"
                element={
                  <ProtectedRoute allowedRoles={['citizen']}>
                    <CitizenOverviewPage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </LanguageProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Citizen Portal Sign In')).toBeInTheDocument()
    })
  })

  it('shows Access Denied when a citizen tries to access officer route', async () => {
    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValue({
      user_id: 'USR-CIT1',
      full_name: 'Citizen User',
      email: 'cit@example.com',
      role: 'citizen',
      is_active: true,
      created_at: '2026-12-16T08:00:00Z',
      updated_at: '2026-12-16T08:00:00Z',
    })

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/app/overview"
              element={
                <ProtectedRoute allowedRoles={['officer', 'admin']}>
                  <div>Officer Dashboard</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Access Denied')).toBeInTheDocument()
    })
  })

  it('logs in a department_user and redirects to /department/overview', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    vi.spyOn(authService, 'loginUser').mockResolvedValue({
      authenticated: true,
      user: {
        user_id: 'USR-DEPT1',
        full_name: 'Water Dept Lead',
        email: 'dept@gov.in',
        role: 'department_user',
        department_id: 'D002',
        department_name: 'Water Supply Department',
        is_active: true,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
    })
    vi.spyOn(roleWorkspaceService, 'fetchDepartmentOverview').mockResolvedValue({
      department_id: 'D002',
      department_name: 'Water Supply Department',
      total_assigned: 5,
      newly_assigned: 2,
      pending_review: 1,
      in_progress: 2,
      resolved: 1,
      sla_at_risk: 1,
      overdue: 0,
    })

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/department/overview" element={<DepartmentOverviewPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('you@example.com'), 'dept@gov.in')
    await user.type(screen.getByPlaceholderText('••••••••'), 'DeptPassword123!')
    const signInButtons = screen.getAllByRole('button', { name: /Sign In/i })
    await user.click(signInButtons[signInButtons.length - 1])

    await waitFor(() => {
      expect(screen.getByText('Department Redressal Overview')).toBeInTheDocument()
      expect(screen.getByText('5')).toBeInTheDocument()
    })
  })

  it('registers a citizen and redirects to /citizen/overview', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    vi.spyOn(authService, 'initiateCitizenRegistration').mockResolvedValue({
      status: 'otp_required',
      email: 'aarav@example.com',
      expires_in_seconds: 300,
      resend_cooldown_seconds: 60,
      message: 'Verification OTP generated.',
    })
    vi.spyOn(authService, 'verifyCitizenRegistrationOtp').mockResolvedValue({
      authenticated: true,
      user: {
        user_id: 'USR-NEW1',
        full_name: 'Aarav Deshmukh',
        email: 'aarav@example.com',
        role: 'citizen',
        is_active: true,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
    })
    vi.spyOn(roleWorkspaceService, 'fetchCitizenOverview').mockResolvedValue({
      total_submitted: 0,
      pending_count: 0,
      in_progress_count: 0,
      resolved_count: 0,
      recent_grievances: [],
    })

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/citizen/overview" element={<CitizenOverviewPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('Aarav Deshmukh'), 'Aarav Deshmukh')
    await user.type(screen.getByPlaceholderText('citizen@example.com'), 'aarav@example.com')
    await user.type(screen.getByPlaceholderText('••••••••'), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: /Create Citizen Account/i }))

    await waitFor(() => {
      expect(screen.getByLabelText('6-Digit Verification OTP')).toBeInTheDocument()
    })
    await user.type(screen.getByLabelText('6-Digit Verification OTP'), '123456')
    await user.click(screen.getByRole('button', { name: /Verify & Activate Account/i }))

    await waitFor(() => {
      expect(screen.getByText('Your Citizen Portal')).toBeInTheDocument()
    })
  })

  it('provisions a department account on AdminUsersPage', async () => {
    const user = userEvent.setup()
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
      total_pages: 0,
    })
    vi.spyOn(referenceService, 'fetchDepartments').mockResolvedValue({
      items: [
        {
          department_id: 'D002',
          department_name: 'Water Supply Department',
          service_scope: 'Water',
          jurisdiction_type: 'Municipal',
          jurisdiction_mapping: 'Ward 1-20',
          notes: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(authService, 'fetchAdminUsers').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 50,
      total_pages: 0,
    })
    const createSpy = vi.spyOn(authService, 'createAdminUser').mockResolvedValue({
      user_id: 'USR-D002',
      full_name: 'Water Staff',
      email: 'water@gov.in',
      role: 'department_user',
      department_id: 'D002',
      department_name: 'Water Supply Department',
      is_active: true,
      created_at: '2026-12-16T08:00:00Z',
      updated_at: '2026-12-16T08:00:00Z',
    })

    render(
      <MemoryRouter initialEntries={['/app/admin/users']}>
        <Routes>
          <Route path="/app/admin/users" element={<AdminUsersPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText(/D002 — Water Supply Department/i)).toBeInTheDocument())
    await user.type(screen.getByPlaceholderText('Officer / Staff Name'), 'Water Staff')
    await user.type(screen.getByPlaceholderText('staff@grievanceguard.gov'), 'water@gov.in')
    await user.type(screen.getByPlaceholderText('Min 8 characters'), 'DeptPass123!')
    await selectThemedOption(user, screen.getByLabelText('Department'), 'D002')
    await user.click(screen.getByRole('button', { name: /Provision Account/i }))

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1))
    expect(screen.getByText(/Provisioned department_user account/i)).toBeInTheDocument()
  })
})
