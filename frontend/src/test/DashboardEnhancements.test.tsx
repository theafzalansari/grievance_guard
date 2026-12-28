import { selectThemedOption } from './themedSelectHelpers'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainLayout } from '../layouts/MainLayout'
import { AiOperationsPage } from '../pages/AiOperationsPage'
import { AuditLogsPage } from '../pages/AuditLogsPage'
import { HomePage } from '../pages/HomePage'
import { IncidentClustersPage } from '../pages/IncidentClustersPage'
import { SettingsPage } from '../pages/SettingsPage'
import * as auditService from '../services/auditService'
import * as clusterService from '../services/clusterService'
import * as dashboardService from '../services/dashboardService'
import * as healthService from '../services/healthService'
import * as slaService from '../services/slaService'
import { PREFERENCES_STORAGE_KEY } from '../services/preferencesStore'

describe('Dashboard UX, AI Operations & Settings Enhancements', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('opens AuditLogsPage modal on Inspect and closes on Escape', async () => {
    const user = userEvent.setup()
    const ev: auditService.AuditEvent = {
      event_id: 'AUD-2026-MODAL1',
      event_type: 'GRIEVANCE_SUBMITTED',
      actor_type: 'citizen',
      actor_id: null,
      entity_type: 'grievance',
      entity_id: 'GG-2026-000010',
      timestamp: '2026-12-16T10:00:00Z',
      metadata: { category_id: 'C003' },
      correlation_id: null,
    }
    vi.spyOn(auditService, 'fetchAuditSummary').mockResolvedValue({
      total_events: 1,
      by_event_type: { GRIEVANCE_SUBMITTED: 1 },
      by_actor_type: { citizen: 1 },
      latest_event_at: '2026-12-16T10:00:00Z',
    })
    vi.spyOn(auditService, 'fetchAuditLogs').mockResolvedValue({
      items: [ev],
      total: 1,
      page: 1,
      page_size: 15,
      total_pages: 1,
    })
    vi.spyOn(auditService, 'fetchAuditEventById').mockResolvedValue(ev)

    render(
      <MemoryRouter initialEntries={['/app/audit-logs']}>
        <Routes>
          <Route
            path="/app/audit-logs"
            element={
              <MainLayout>
                <AuditLogsPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('AUD-2026-MODAL1')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Inspect/i }))

    const dialog = await screen.findByRole('dialog', { name: 'Audit event detail panel' })
    expect(dialog).toBeInTheDocument()
    expect(dialog).toHaveTextContent('C003')

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Audit event detail panel' })).not.toBeInTheDocument()
    })
  })

  it('opens IncidentClustersPage modal on View and updates cluster status', async () => {
    const user = userEvent.setup()
    const cluster: clusterService.IncidentCluster = {
      cluster_id: 'CLU-2026-000099',
      title: 'Water Pipeline Burst — Haveli',
      summary: 'Repeated complaints regarding main pipe leak.',
      grievance_ids: ['GG-2026-000001', 'GG-2026-000002'],
      grievance_count: 2,
      category_id: 'C003',
      category: 'Water Supply',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Ward 4' },
      average_similarity: 0.92,
      status: 'active',
      created_at: '2026-12-16T08:00:00Z',
      updated_at: '2026-12-16T08:00:00Z',
    }
    vi.spyOn(clusterService, 'fetchClusters').mockResolvedValue({
      items: [cluster],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(clusterService, 'fetchClusterById').mockResolvedValue(cluster)
    const updateSpy = vi
      .spyOn(clusterService, 'updateClusterStatus')
      .mockResolvedValue({ ...cluster, status: 'monitoring' })

    render(
      <MemoryRouter initialEntries={['/app/clusters']}>
        <Routes>
          <Route
            path="/app/clusters"
            element={
              <MainLayout>
                <IncidentClustersPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('CLU-2026-000099')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /View/i }))

    const dialog = await screen.findByRole('dialog', { name: 'Cluster detail panel' })
    expect(dialog).toBeInTheDocument()
    expect(dialog).toHaveTextContent('92%')

    await user.click(screen.getByRole('button', { name: 'monitoring' }))
    await waitFor(() => expect(updateSpy).toHaveBeenCalledWith('CLU-2026-000099', 'monitoring'))
  })

  it('renders SLA Alerts & Escalations and Operational Shortcuts on cleaned Officer Overview', async () => {
    vi.spyOn(healthService, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'GrievanceGuard API',
      version: '0.1.0',
      environment: 'development',
      timestamp: '2026-12-16T10:00:00Z',
      database: { connected: true, status: 'connected', database: 'grievance_guard', error: null },
      ai: { gemini_configured: true, gemini_model: 'gemini-3.5-flash-lite' },
    })
    vi.spyOn(dashboardService, 'fetchDashboardSummary').mockResolvedValue({
      total_grievances: 2,
      pending_review: 1,
      sla_at_risk: 0,
      resolved: 1,
      department_grievance_counts: { D002: 2 },
      recent_grievances: [],
      reference_counts: { categories: 30, department_directory: 20, grievance_history: 800 },
    })
    vi.spyOn(slaService, 'fetchSlaAlerts').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 5,
      total_pages: 0,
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

    await waitFor(() => expect(screen.getByText('No active SLA alerts')).toBeInTheDocument())
    expect(screen.getByText('SLA Alerts & Escalations')).toBeInTheDocument()
    expect(screen.getByText('Operational Shortcuts')).toBeInTheDocument()
    expect(screen.queryByText('Platform Milestones')).not.toBeInTheDocument()
    expect(screen.queryByText('Operational Activity')).not.toBeInTheDocument()
  })

  it('renders AiOperationsPage with all 5 LangGraph agents and RAG stats', async () => {
    vi.spyOn(healthService, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'GrievanceGuard API',
      version: '0.1.0',
      environment: 'development',
      timestamp: '2026-12-16T10:00:00Z',
      database: { connected: true, status: 'connected', database: 'grievance_guard', error: null },
      ai: { gemini_configured: true, gemini_model: 'gemini-3.5-flash-lite' },
    })
    vi.spyOn(dashboardService, 'fetchDashboardSummary').mockResolvedValue({
      total_grievances: 0,
      pending_review: 0,
      sla_at_risk: 0,
      resolved: 0,
      department_grievance_counts: {},
      recent_grievances: [],
      reference_counts: { categories: 30, department_directory: 20, grievance_history: 800 },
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

    await waitFor(() => expect(screen.getByText('800 records')).toBeInTheDocument())
    expect(screen.getByText('Intake Normalizer')).toBeInTheDocument()
    expect(screen.getByText('Policy Guard')).toBeInTheDocument()
    expect(screen.getByText('Department Router')).toBeInTheDocument()
    expect(screen.getByText('Runtime Execution Metrics: Not Available')).toBeInTheDocument()
  })

  it('persists SettingsPage preferences in localStorage and resets cleanly', async () => {
    const user = userEvent.setup()
    vi.spyOn(healthService, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'GrievanceGuard API',
      version: '0.1.0',
      environment: 'development',
      timestamp: '2026-12-16T10:00:00Z',
      database: { connected: true, status: 'connected', database: 'grievance_guard', error: null },
      ai: { gemini_configured: true, gemini_model: 'gemini-3.5-flash-lite' },
    })

    render(
      <MemoryRouter initialEntries={['/app/settings']}>
        <Routes>
          <Route
            path="/app/settings"
            element={
              <MainLayout>
                <SettingsPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await selectThemedOption(user, screen.getByLabelText('Table Density'), 'compact')
    await user.click(screen.getByRole('button', { name: /Save Preferences/i }))

    expect(screen.getByText(/Local workspace preferences saved/i)).toBeInTheDocument()
    const stored = JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) || '{}')
    expect(stored.general.tableDensity).toBe('compact')

    await user.click(screen.getByRole('button', { name: /Reset to Defaults/i }))
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull()
  })
})
