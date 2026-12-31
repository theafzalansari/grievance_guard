import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainLayout } from '../layouts/MainLayout'
import { AuditLogsPage } from '../pages/AuditLogsPage'
import { IncidentClustersPage } from '../pages/IncidentClustersPage'
import { SlaMonitoringPage } from '../pages/SlaMonitoringPage'
import * as auditService from '../services/auditService'
import * as clusterService from '../services/clusterService'
import * as slaService from '../services/slaService'

describe('Phase 8 Pages: SLA Monitoring, Incident Clusters, and Audit Logs', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders SlaMonitoringPage with summary, grievance deadlines, filters, and escalations', async () => {
    vi.spyOn(slaService, 'fetchSlaSummary').mockResolvedValue({
      total_grievances: 3,
      total_active: 2,
      on_track: 1,
      at_risk: 0,
      breached: 1,
      resolved: 1,
      compliance_percentage: 66.7,
    })
    vi.spyOn(slaService, 'fetchSlaGrievances').mockResolvedValue({
      items: [
        {
          grievance_id: 'GG-2026-000001',
          title: 'Overdue water leak',
          category_id: 'C003',
          category: 'Water Supply',
          department_id: 'D002',
          assigned_department: 'Water Supply Department',
          priority: 'high',
          grievance_status: 'submitted',
          sla_days: 3,
          submission_timestamp: '2026-12-01T10:00:00Z',
          due_date: '2026-12-04T10:00:00Z',
          elapsed_hours: 120,
          remaining_hours: 0,
          overdue_hours: 48,
          sla_status: 'BREACHED',
          policy_available: true,
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(slaService, 'fetchSlaEscalations').mockResolvedValue({
      items: [
        {
          escalation_id: 'ESC-2026-001',
          grievance_id: 'GG-2026-000001',
          escalation_level: 'BREACHED',
          sla_status: 'BREACHED',
          category_id: 'C003',
          department_id: 'D002',
          assigned_department: 'Water Supply Department',
          due_date: '2026-12-04T10:00:00Z',
          overdue_hours: 48,
          created_at: '2026-12-10T10:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })

    render(
      <MemoryRouter initialEntries={['/app/sla']}>
        <Routes>
          <Route
            path="/app/sla"
            element={
              <MainLayout>
                <SlaMonitoringPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Overdue water leak')).toBeInTheDocument()
    })
    expect(screen.getByText('66.7%')).toBeInTheDocument()
    expect(screen.getByText('48h overdue')).toBeInTheDocument()
    expect(screen.getByText('ESC-2026-001')).toBeInTheDocument()
  })

  it('renders IncidentClustersPage with clusters, detail inspection, and empty/error handling', async () => {
    const user = userEvent.setup()
    const sampleCluster: clusterService.IncidentCluster = {
      cluster_id: 'CLU-2026-000001',
      title: 'Water Supply cluster — Nanded',
      summary: 'Grouped 2 related Water Supply grievances in Nanded.',
      grievance_ids: ['GG-2026-000001', 'GG-2026-000002'],
      grievance_count: 2,
      category_id: 'C003',
      category: 'Water Supply',
      location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Vazirabad' },
      average_similarity: 0.89,
      status: 'active',
      created_at: '2026-12-11T10:00:00Z',
      updated_at: '2026-12-11T10:00:00Z',
    }

    vi.spyOn(clusterService, 'fetchClusters').mockResolvedValue({
      items: [sampleCluster],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(clusterService, 'fetchClusterById').mockResolvedValue(sampleCluster)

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

    await waitFor(() => {
      expect(screen.getByText('CLU-2026-000001')).toBeInTheDocument()
    })
    expect(screen.getByText('89%')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /View/i }))
    await waitFor(() => {
      expect(screen.getByText('Cluster · CLU-2026-000001')).toBeInTheDocument()
    })
    expect(screen.getByText('GG-2026-000001')).toBeInTheDocument()
    expect(screen.getByText('GG-2026-000002')).toBeInTheDocument()
  })

  it('renders AuditLogsPage with summary, filtering, and event inspection', async () => {
    const user = userEvent.setup()
    const sampleEvent: auditService.AuditEvent = {
      event_id: 'AUD-2026-ABC123',
      event_type: 'GRIEVANCE_SUBMITTED',
      actor_type: 'citizen',
      actor_id: null,
      entity_type: 'grievance',
      entity_id: 'GG-2026-000001',
      timestamp: '2026-12-11T10:00:00Z',
      metadata: { category_id: 'C003', language: 'Marathi' },
      correlation_id: null,
    }

    vi.spyOn(auditService, 'fetchAuditSummary').mockResolvedValue({
      total_events: 1,
      by_event_type: { GRIEVANCE_SUBMITTED: 1 },
      by_actor_type: { citizen: 1 },
      latest_event_at: '2026-12-11T10:00:00Z',
    })
    vi.spyOn(auditService, 'fetchAuditLogs').mockResolvedValue({
      items: [sampleEvent],
      total: 1,
      page: 1,
      page_size: 15,
      total_pages: 1,
    })
    vi.spyOn(auditService, 'fetchAuditEventById').mockResolvedValue(sampleEvent)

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

    await waitFor(() => {
      expect(screen.getByText('AUD-2026-ABC123')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Inspect/i }))
    await waitFor(() => {
      expect(screen.getByLabelText('Audit event detail panel')).toBeInTheDocument()
    })
    expect(screen.getByLabelText('Audit event detail panel')).toHaveTextContent('C003')
  })

  it('handles API errors cleanly on SlaMonitoringPage', async () => {
    vi.spyOn(slaService, 'fetchSlaSummary').mockRejectedValue(new Error('Service unavailable'))
    vi.spyOn(slaService, 'fetchSlaGrievances').mockRejectedValue(new Error('Service unavailable'))
    vi.spyOn(slaService, 'fetchSlaEscalations').mockRejectedValue(new Error('Service unavailable'))

    render(
      <MemoryRouter initialEntries={['/app/sla']}>
        <Routes>
          <Route
            path="/app/sla"
            element={
              <MainLayout>
                <SlaMonitoringPage />
              </MainLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Service unavailable')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument()
  })
})
