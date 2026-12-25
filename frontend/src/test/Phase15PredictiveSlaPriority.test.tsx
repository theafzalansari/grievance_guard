import { selectThemedOptionByClick } from './themedSelectHelpers'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { GrievancesPage } from '../pages/GrievancesPage'
import { SlaMonitoringPage } from '../pages/SlaMonitoringPage'
import { DepartmentSlaPage } from '../pages/department/DepartmentSlaPage'
import * as grievanceService from '../services/grievanceService'
import * as roleWorkspaceService from '../services/roleWorkspaceService'
import * as slaService from '../services/slaService'

vi.mock('../services/grievanceService')
vi.mock('../services/slaService')
vi.mock('../services/roleWorkspaceService')

const sampleGrievance: grievanceService.Grievance = {
  grievance_id: 'GG-2026-000150',
  title: 'Water pipeline rupture in Bhokar',
  description: 'Broken main pipe causing outage for 600 residents.',
  language: 'English',
  category_id: 'C001',
  category: 'Water Supply',
  department_id: 'D002',
  assigned_department: 'Water Supply Department',
  location: { district: 'Nanded', taluka: 'Bhokar', village_or_city: 'Bhokar Town' },
  urgency: 'high',
  severity: 'high',
  priority: 'high',
  affected_population: 600,
  status: 'in_review',
  is_sensitive: false,
  identity_hiding_required: false,
  auto_resolution_allowed: false,
  priority_score: 64,
  priority_band: 'high',
  priority_explanation: {
    severity_input: 'high',
    severity_score: 4,
    severity_reason: 'High severity impact reported.',
    urgency_input: 'high',
    urgency_score: 4,
    urgency_reason: 'High urgency requiring prompt action.',
    affected_population_input: 600,
    affected_population_score: 4,
    affected_population_reason: 'Large locality impact (600 people estimated; scale 4/5).',
    priority_score: 64,
    priority_band: 'high',
    explanation_text: 'High priority (score 64/125) because severity is high (4/5), urgency is high (4/5), and affected population impact is 4/5.',
    calculation_version: 'holistic-v1',
    calculated_at: '2026-12-18T10:00:00Z',
    has_missing_or_estimated_inputs: false,
  },
  sla_prediction: {
    risk_classification: 'AT_RISK',
    predicted_duration_hours: 192,
    predicted_completion_date: '2026-12-26T10:00:00Z',
    predicted_remaining_hours: 96,
    historical_median_hours: 192,
    historical_sample_count: 8,
    historical_ratio_to_sla: 1.6,
    prediction_grouping_level: 'category_taluka',
    prediction_confidence: 'medium',
    risk_explanation: 'Similar grievances in this category in Bhokar historically take 1.60x the prescribed 5d SLA.',
    model_version: 'hist-median-v1',
  },
  latest_sla_alert_at: '2026-12-18T11:00:00Z',
  created_at: '2026-12-14T10:00:00Z',
  updated_at: '2026-12-18T11:00:00Z',
}

describe('Phase 15: Predictive SLA & Holistic Priority UI', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('displays priority score, explanation, predictive SLA risk, and sort/filter controls on GrievancesPage', async () => {
    vi.mocked(grievanceService.fetchGrievances).mockResolvedValue({
      items: [sampleGrievance],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.mocked(grievanceService.fetchGrievanceById).mockResolvedValue(sampleGrievance)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <GrievancesPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('GG-2026-000150')).toBeTruthy())

    // Sort by highest priority
    const sortSelect = screen.getByLabelText('Sort Queue')
    selectThemedOptionByClick(sortSelect, 'priority_score')
    await waitFor(() =>
      expect(vi.mocked(grievanceService.fetchGrievances)).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort_by: 'priority_score' }),
        expect.any(AbortSignal),
      ),
    )

    // Open modal and inspect holistic priority & predictive SLA details
    fireEvent.click(screen.getByRole('button', { name: 'Inspect GG-2026-000150' }))
    await waitFor(() =>
      expect(screen.getByText(/High priority \(score 64\/125\)/i)).toBeTruthy(),
    )
    expect(screen.getByText(/Similar grievances in this category in Bhokar/i)).toBeTruthy()
  })

  it('renders proactive predictive alerts and predicted completion on SlaMonitoringPage in Hindi', async () => {
    localStorage.setItem('gg_ui_language_v1', 'hi')
    vi.mocked(slaService.fetchSlaSummary).mockResolvedValue({
      total_grievances: 1,
      total_active: 1,
      on_track: 0,
      at_risk: 1,
      breached: 0,
      resolved: 0,
      compliance_percentage: 0,
    })
    vi.mocked(slaService.fetchSlaEscalations).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 10,
      total_pages: 0,
    })
    vi.mocked(slaService.fetchSlaAlerts).mockResolvedValue({
      items: [
        {
          alert_id: 'ALT-2026-01',
          grievance_id: 'GG-2026-000150',
          alert_tier: 'HIGH_RISK',
          risk_classification: 'AT_RISK',
          category_id: 'C001',
          department_id: 'D002',
          assigned_department: 'Water Supply Department',
          explanation: 'Predicted completion exceeds deadline.',
          active: true,
          created_at: '2026-12-18T11:00:00Z',
          updated_at: '2026-12-18T11:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.mocked(slaService.fetchSlaGrievances).mockResolvedValue({
      items: [
        {
          grievance_id: 'GG-2026-000150',
          title: 'Water pipeline rupture in Bhokar',
          category_id: 'C001',
          category: 'Water Supply',
          department_id: 'D002',
          assigned_department: 'Water Supply Department',
          priority: 'high',
          priority_score: 64,
          priority_band: 'high',
          grievance_status: 'in_review',
          sla_days: 5,
          submission_timestamp: '2026-12-14T10:00:00Z',
          due_date: '2026-12-19T10:00:00Z',
          elapsed_hours: 96,
          remaining_hours: 24,
          overdue_hours: 0,
          sla_status: 'AT_RISK',
          policy_available: true,
          predicted_completion_date: '2026-12-26T10:00:00Z',
          predicted_remaining_hours: 96,
          historical_sample_count: 8,
          prediction_confidence: 'medium',
          risk_explanation: 'Similar grievances take 1.60x SLA.',
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <SlaMonitoringPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('सक्रिय पूर्वानुमानित अलर्ट')).toBeTruthy())
    expect(screen.getByText('Predicted completion exceeds deadline.')).toBeTruthy()
    expect(screen.getByText(/64\/125/)).toBeTruthy()
  })

  it('shows department-scoped predictive SLA details on DepartmentSlaPage', async () => {
    vi.mocked(roleWorkspaceService.fetchDepartmentSla).mockResolvedValue({
      items: [
        {
          grievance_id: 'GG-2026-000201',
          title: 'Road pothole repair',
          category_id: 'C002',
          category: 'Roads',
          department_id: 'D001',
          assigned_department: 'Public Works Department',
          priority: 'high',
          priority_score: 48,
          grievance_status: 'in_review',
          sla_days: 7,
          submission_timestamp: '2026-12-14T10:00:00Z',
          due_date: '2026-12-21T10:00:00Z',
          elapsed_hours: 96,
          remaining_hours: 72,
          overdue_hours: 0,
          sla_status: 'ON_TRACK',
          policy_available: true,
          predicted_completion_date: '2026-12-19T10:00:00Z',
          prediction_confidence: 'high',
          risk_explanation: 'Within SLA margin.',
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <DepartmentSlaPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText(/Priority 48\/125/)).toBeTruthy())
    expect(screen.getByText('Within SLA margin.')).toBeTruthy()
  })
})
