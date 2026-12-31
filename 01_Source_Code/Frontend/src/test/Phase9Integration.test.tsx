import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainLayout } from '../layouts/MainLayout'
import { GrievancesPage } from '../pages/GrievancesPage'
import { TrackGrievancePage } from '../pages/TrackGrievancePage'
import * as grievanceService from '../services/grievanceService'
import * as slaService from '../services/slaService'

const sampleGrievance: grievanceService.Grievance = {
  grievance_id: 'GG-2026-000042',
  title: 'Water pipeline leak in Ward 4',
  description: 'Broken main pipe near Ward 4 school.',
  language: 'Marathi',
  category_id: 'C003',
  category: 'Water Supply',
  subcategory: 'Pipeline Leak',
  department_id: 'D002',
  assigned_department: 'Water Supply Department',
  location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Ward 4' },
  urgency: 'high',
  severity: 'medium',
  priority: 'high',
  affected_population: null,
  status: 'submitted',
  is_sensitive: false,
  identity_hiding_required: false,
  auto_resolution_allowed: true,
  potential_duplicates: [
    {
      grievance_id: 'GG-2026-000041',
      similarity_score: 0.91,
      source: 'operational',
      title: 'Water pipeline leak near Ward 4',
    },
  ],
  created_at: '2026-12-16T08:00:00Z',
  updated_at: '2026-12-16T08:00:00Z',
}

describe('Phase 9 Integration: Citizen Tracking & Officer Status Controls', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('tracks a grievance by ID with SLA status on TrackGrievancePage', async () => {
    const user = userEvent.setup()
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(sampleGrievance)
    vi.spyOn(slaService, 'fetchSlaGrievanceById').mockResolvedValue({
      grievance_id: 'GG-2026-000042',
      title: sampleGrievance.title,
      category_id: 'C003',
      category: 'Water Supply',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      priority: 'high',
      grievance_status: 'submitted',
      sla_days: 5,
      submission_timestamp: '2026-12-16T08:00:00Z',
      due_date: '2026-12-21T08:00:00Z',
      elapsed_hours: 4,
      remaining_hours: 116,
      overdue_hours: 0,
      sla_status: 'ON_TRACK',
      policy_available: true,
    })

    render(
      <MemoryRouter initialEntries={['/track-grievance']}>
        <Routes>
          <Route path="/track-grievance" element={<TrackGrievancePage />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText('Grievance Tracking ID'), 'GG-2026-000042')
    await user.click(screen.getByRole('button', { name: /Track Status/i }))

    await waitFor(() => {
      expect(screen.getByLabelText('Tracked grievance summary')).toBeInTheDocument()
    })
    expect(screen.getByText('Water Supply Department')).toBeInTheDocument()
    expect(screen.getByText(/ON_TRACK/i)).toBeInTheDocument()
  })

  it('shows advisory duplicate candidates and updates status from GrievancesPage', async () => {
    const user = userEvent.setup()
    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [sampleGrievance],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(sampleGrievance)
    const updateSpy = vi
      .spyOn(grievanceService, 'updateGrievanceStatus')
      .mockResolvedValue({ ...sampleGrievance, status: 'in_review' })

    render(
      <MemoryRouter initialEntries={['/app/grievances']}>
        <Routes>
          <Route
            path="/app/grievances"
            element={
              <MainLayout>
                <GrievancesPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('GG-2026-000042')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Inspect GG-2026-000042/i }))

    await waitFor(() => {
      expect(screen.getByText(/GG-2026-000041 \(91% match\)/i)).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Mark in review/i }))

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('GG-2026-000042', 'in_review')
    })
    expect(screen.getByText(/Status updated to in_review\./i)).toBeInTheDocument()
  })
})
