import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { AdminActivityPage } from '../pages/admin/AdminActivityPage'
import { AdminGrievancesPage } from '../pages/admin/AdminGrievancesPage'
import { AdminIncidentMapPage } from '../pages/admin/AdminIncidentMapPage'
import { AdminOverviewPage } from '../pages/admin/AdminOverviewPage'
import * as adminOpsService from '../services/adminOpsService'
import * as grievanceService from '../services/grievanceService'

vi.mock('../services/adminOpsService')
vi.mock('../services/grievanceService')

describe('Administrator Workspace Redesign', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('renders AdminOverviewPage with KPIs, department table, officer table, and priority attention in Hindi', async () => {
    localStorage.setItem('gg_ui_language_v1', 'hi')
    vi.mocked(adminOpsService.fetchAdminOverview).mockResolvedValue({
      kpis: {
        total_grievances: 12,
        submitted: 3,
        in_progress: 4,
        pending_citizen_confirmation: 1,
        resolved: 2,
        escalated: 1,
        overdue_breached: 1,
      },
      departments: [
        {
          department_id: 'D002',
          department_name: 'Water Supply Department',
          staff_count: 3,
          total_assigned: 6,
          pending: 4,
          resolved: 2,
          overdue: 1,
          escalated: 1,
          resolution_rate: 33.3,
          avg_resolution_hours: 42.5,
        },
      ],
      officers: [
        {
          user_id: 'USR-1',
          full_name: 'Asha Deshmukh',
          email: 'asha@example.gov.in',
          role: 'department_user',
          department_id: 'D002',
          department_name: 'Water Supply Department',
          is_active: true,
          assigned_grievances: 4,
          pending: 3,
          resolved: 1,
          overdue: 1,
          escalated: 0,
          avg_resolution_hours: 30,
          last_activity_at: '2026-12-18T10:00:00Z',
        },
      ],
      priority_attention: [
        {
          grievance_id: 'GG-2026-000010',
          title: 'Urgent main leak',
          bucket: 'breached',
          status: 'escalated',
          priority_score: 80,
          priority_band: 'critical',
          assigned_department: 'Water Supply Department',
          sla_status: 'BREACHED',
          created_at: '2026-12-10T10:00:00Z',
        },
      ],
      recent_activity: [],
    })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <AdminOverviewPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('प्रशासक परिचालन नियंत्रण केंद्र')).toBeTruthy())
    expect(screen.getByText('Asha Deshmukh')).toBeTruthy()
    expect(screen.getByText('Urgent main leak')).toBeTruthy()
  })

  it('enforces mandatory reassignment reason on AdminGrievancesPage', async () => {
    const sample: grievanceService.Grievance = {
      grievance_id: 'GG-2026-000011',
      title: 'Pipe burst',
      description: 'Water pipe burst.',
      language: 'English',
      category: 'Water Supply',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      location: { district: 'Nanded', taluka: 'Bhokar', village_or_city: 'Bhokar' },
      urgency: 'high',
      severity: 'high',
      affected_population: 200,
      status: 'in_review',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: false,
      created_at: '2026-12-15T10:00:00Z',
      updated_at: '2026-12-15T10:00:00Z',
    }
    vi.mocked(grievanceService.fetchGrievances).mockResolvedValue({
      items: [sample],
      total: 1,
      page: 1,
      page_size: 12,
      total_pages: 1,
    })
    vi.mocked(grievanceService.fetchGrievanceById).mockResolvedValue(sample)
    vi.mocked(adminOpsService.fetchAdminDepartments).mockResolvedValue({
      items: [
        { department_id: 'D001', department_name: 'Public Works Department', staff_count: 1, total_assigned: 0, pending: 0, resolved: 0, overdue: 0, escalated: 0, resolution_rate: 0, avg_resolution_hours: null },
        { department_id: 'D002', department_name: 'Water Supply Department', staff_count: 1, total_assigned: 1, pending: 1, resolved: 0, overdue: 0, escalated: 0, resolution_rate: 0, avg_resolution_hours: null },
      ],
      total: 2,
    })
    vi.mocked(adminOpsService.fetchAdminOfficers).mockResolvedValue({ items: [], total: 0 })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <AdminGrievancesPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('GG-2026-000011')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }))
    await waitFor(() => expect(screen.getByLabelText('Assign Department')).toBeTruthy())

    fireEvent.change(screen.getByLabelText('Assign Department'), { target: { value: 'D001' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reassign Case' }))
    await waitFor(() =>
      expect(screen.getByText('Please enter a mandatory reason before reassigning.')).toBeTruthy(),
    )
  })

  it('renders AdminActivityPage and honest AdminIncidentMapPage placeholder', async () => {
    vi.mocked(adminOpsService.fetchAdminActivity).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 40,
      total_pages: 0,
    })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <AdminActivityPage />
          <AdminIncidentMapPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() =>
      expect(screen.getByText('No operational events match the selected filters.')).toBeTruthy(),
    )
    expect(screen.getByText(/GIS Incident Map will be integrated/i)).toBeTruthy()
  })
})
