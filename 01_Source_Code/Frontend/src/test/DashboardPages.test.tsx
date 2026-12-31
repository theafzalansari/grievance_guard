import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PROJECT_ROADMAP, getPhaseLabel } from '../data/roadmap'
import { MainLayout } from '../layouts/MainLayout'
import { AiOperationsPage } from '../pages/AiOperationsPage'
import { DepartmentsPage } from '../pages/DepartmentsPage'
import { HomePage } from '../pages/HomePage'
import * as dashboardService from '../services/dashboardService'
import * as healthService from '../services/healthService'
import * as referenceService from '../services/referenceService'

describe('Dashboard Integration, Status Indicators, and Roadmap Labels', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('displays real KPI numbers and recent grievances on Overview', async () => {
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
    })

    vi.spyOn(dashboardService, 'fetchDashboardSummary').mockResolvedValue({
      total_grievances: 5,
      pending_review: 3,
      sla_at_risk: 1,
      resolved: 2,
      department_grievance_counts: { D002: 3 },
      recent_grievances: [
        {
          grievance_id: 'GG-2026-000005',
          title: 'Pipeline leak in Ward 4',
          description: 'Leaking pipe.',
          language: 'English',
          category: 'Water Supply',
          location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Ward 4' },
          urgency: 'high',
          severity: 'medium',
          priority: 'high',
          affected_population: null,
          assigned_department: 'Water Supply Department',
          status: 'submitted',
          is_sensitive: false,
          identity_hiding_required: false,
          auto_resolution_allowed: true,
          submission_date: '2026-12-11T10:00:00Z',
          created_at: '2026-12-11T10:00:00Z',
          updated_at: '2026-12-11T10:00:00Z',
        },
      ],
      reference_counts: { categories: 30, department_directory: 20, grievance_history: 800 },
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

    await waitFor(() => {
      expect(screen.getByText('GG-2026-000005')).toBeInTheDocument()
    })
    expect(screen.getByText('Pipeline leak in Ward 4')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('shows API failure state and Backend Unreachable indicator when FastAPI is down', async () => {
    vi.spyOn(healthService, 'fetchHealthStatus').mockRejectedValue(new Error('Network error'))
    vi.spyOn(dashboardService, 'fetchDashboardSummary').mockRejectedValue(new Error('Network error'))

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

    await waitFor(() => {
      expect(screen.getByText('Backend Unreachable')).toBeInTheDocument()
    })
    expect(screen.getByText('Unable to load dashboard summary')).toBeInTheDocument()
  })

  it('renders DepartmentsPage with directory entries and grievance counts', async () => {
    vi.spyOn(referenceService, 'fetchDepartments').mockResolvedValue({
      items: [
        {
          department_id: 'D002',
          department_name: 'Water Supply Department',
          service_scope: 'Water supply and pipeline maintenance',
          jurisdiction_type: 'District-wide',
          jurisdiction_mapping: 'All talukas',
          notes: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValue({
      items: [
        {
          category_id: 'C003',
          category: 'Water Supply',
          subcategory: 'Pipeline leakage',
          responsible_department_id: 'D002',
          responsible_department: 'Water Supply Department',
          default_assignee: 'Duty Officer',
          sla_days: 3,
          sensitive: false,
          identity_hiding: false,
          default_priority: 'HIGH',
          auto_resolution_allowed: true,
          policy_note: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(dashboardService, 'fetchDashboardSummary').mockResolvedValue({
      total_grievances: 4,
      pending_review: 4,
      sla_at_risk: 0,
      resolved: 0,
      department_grievance_counts: { D002: 4 },
      recent_grievances: [],
      reference_counts: { categories: 30, department_directory: 20, grievance_history: 800 },
    })

    render(
      <MemoryRouter initialEntries={['/app/departments']}>
        <Routes>
          <Route
            path="/app/departments"
            element={
              <MainLayout>
                <DepartmentsPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Water Supply Department')).toBeInTheDocument()
    })
    expect(screen.getByText('D002')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
  })

  it('verifies centralized roadmap labels and AiOperationsPage status', async () => {
    expect(PROJECT_ROADMAP).toHaveLength(9)
    expect(getPhaseLabel(5)).toBe('Phase 5 — Deterministic Policy Engine [COMPLETED]')
    expect(getPhaseLabel(6)).toBe('Phase 6 — RAG and Precedent Retrieval [COMPLETED]')
    expect(getPhaseLabel(8)).toBe(
      'Phase 8 — SLA Intelligence, Duplicate Clusters and Audit Trail [COMPLETED]',
    )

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

    render(
      <MemoryRouter initialEntries={['/app/ai-operations']}>
        <Routes>
          <Route
            path="/app/ai-operations"
            element={
              <MainLayout>
                <AiOperationsPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Configured (server-side)')).toBeInTheDocument()
    })
    expect(screen.getByText(/Phase 6 — RAG and Precedent Retrieval \[COMPLETED\]/i)).toBeInTheDocument()
  })
})
