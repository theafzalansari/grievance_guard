import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainLayout } from '../layouts/MainLayout'
import { GrievancesPage } from '../pages/GrievancesPage'
import { HomePage } from '../pages/HomePage'
import * as dashboardService from '../services/dashboardService'
import * as grievanceService from '../services/grievanceService'
import * as healthService from '../services/healthService'

describe('Officer Dashboard & GrievancesPage Regressions', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders officer dashboard overview with real empty-state counts when DB is connected', async () => {
    vi.spyOn(healthService, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'GrievanceGuard API',
      version: '0.1.0',
      environment: 'development',
      timestamp: '2026-12-11T10:00:00Z',
      database: {
        connected: true,
        status: 'connected',
        database: 'grievance_guard',
        error: null,
      },
      ai: { gemini_configured: true, gemini_model: 'gemini-2.5-flash' },
    })

    vi.spyOn(dashboardService, 'fetchDashboardSummary').mockResolvedValue({
      total_grievances: 0,
      pending_review: 0,
      sla_at_risk: 0,
      resolved: 0,
      department_grievance_counts: {},
      recent_grievances: [],
      reference_counts: {
        categories: 30,
        department_directory: 20,
        grievance_history: 800,
      },
    })

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <Routes>
          <Route
            path="/app/overview"
            element={
              <MainLayout>
                <HomePage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Officer Redressal Workspace' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText(/Backend Connected · MongoDB Connected/i)).toBeInTheDocument()
    })
    expect(screen.getByText('No operational grievances submitted yet')).toBeInTheDocument()
    expect(screen.getByText(/30 categories, 20 departments, 800 historical records/i)).toBeInTheDocument()
  })

  it('renders GrievancesPage listing and opens live detail view on View click', async () => {
    const user = userEvent.setup()
    const sampleRow: grievanceService.Grievance = {
      grievance_id: 'GG-2026-000010',
      title: 'Water pipeline leak near market',
      description: 'Pipe leaking for three days near main market.',
      attachments: [
        {
          id: 'photo-1',
          filename: 'pipe-leak.jpg',
          mime_type: 'image/jpeg',
          data_base64: 'aGVsbG8=',
          size_bytes: 5,
        },
      ],
      language: 'English',
      category_id: 'C003',
      category: 'Water Supply',
      subcategory: 'Pipeline leakage',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Vazirabad' },
      urgency: 'high',
      severity: 'medium',
      priority: 'high',
      affected_population: null,
      status: 'submitted',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: true,
      submission_date: '2026-12-11T10:00:00Z',
      created_at: '2026-12-11T10:00:00Z',
      updated_at: '2026-12-11T10:00:00Z',
    }

    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [sampleRow],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(sampleRow)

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
      expect(screen.getByText('GG-2026-000010')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Inspect GG-2026-000010' }))
    await waitFor(() => {
      expect(screen.getByText('Grievance Record · GG-2026-000010')).toBeInTheDocument()
    })
    expect(screen.getByText('Pipe leaking for three days near main market.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'pipe-leak.jpg' })).toBeInTheDocument()
  })
})
