import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'
import { CitizenTrackPage } from '../pages/citizen/CitizenTrackPage'
import * as authContext from '../contexts/AuthContext'
import * as aiIntakeService from '../services/aiIntakeService'
import * as grievanceService from '../services/grievanceService'
import * as referenceService from '../services/referenceService'
import * as roleWorkspaceService from '../services/roleWorkspaceService'

const CATEGORIES: referenceService.CategoryReference[] = [
  {
    category_id: 'C003',
    category: 'Water Supply',
    subcategory: 'Pipeline leakage',
    responsible_department_id: 'D002',
    responsible_department: 'Water Supply Department',
    default_assignee: 'Water Duty Officer',
    sla_days: 3,
    sensitive: false,
    identity_hiding: false,
    default_priority: 'HIGH',
    auto_resolution_allowed: true,
    policy_note: null,
  },
  {
    category_id: 'C001',
    category: 'Roads and Infrastructure',
    subcategory: 'Potholes / damaged roads',
    responsible_department_id: 'D001',
    responsible_department: 'Public Works Department',
    default_assignee: 'PWD Duty Officer',
    sla_days: 5,
    sensitive: false,
    identity_hiding: false,
    default_priority: 'HIGH',
    auto_resolution_allowed: true,
    policy_note: null,
  },
]

const DEPARTMENTS: referenceService.DepartmentDirectoryItem[] = [
  {
    department_id: 'D001',
    department_name: 'Public Works Department',
    service_scope: 'Road maintenance',
    jurisdiction_type: 'District-wide',
    jurisdiction_mapping: 'All talukas',
    notes: null,
  },
  {
    department_id: 'D002',
    department_name: 'Water Supply Department',
    service_scope: 'Water supply',
    jurisdiction_type: 'District-wide',
    jurisdiction_mapping: 'All talukas',
    notes: null,
  },
]

function mockAnalyzeResponse(withNearby = true): aiIntakeService.IntakeAnalyzeResponse {
  return {
    success: true,
    original_text: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.',
    detected_language: 'English',
    summary: 'Water pipeline leakage in Haveli.',
    extracted_fields: {
      title: 'Water pipeline leak in Ward 4',
      description: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.',
      category_id: 'C003',
      category: 'Water Supply',
      subcategory: 'Pipeline leakage',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
    },
    relevant_entities: ['water pipeline'],
    missing_information: [],
    clarification_questions: [],
    confidence: 'high',
    explanation: 'Matched Water Supply.',
    requires_human_review: false,
    is_sensitive_category: false,
    identity_hiding_required: false,
    analysis_token: 'tok-feature7',
    nearby_incident: withNearby
      ? {
          cluster_id: 'CLU-2026-000101',
          category: 'Water Supply',
          district: 'Pune',
          taluka: 'Haveli',
          summary: 'Pipeline leakage',
          department: 'Water Department',
          related_count: 3,
          reported_at: '2026-01-01T00:00:00Z',
          status: 'active',
        }
      : null,
  }
}

describe('Feature 7: Already Reported Nearby Frontend Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValue({
      items: CATEGORIES,
      total: CATEGORIES.length,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(referenceService, 'fetchDepartments').mockResolvedValue({
      items: DEPARTMENTS,
      total: DEPARTMENTS.length,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
  })

  it('checks the edited locality at Step 2 and lets the citizen join before review', async () => {
    const user = userEvent.setup()
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue({
      user: { role: 'citizen', user_id: 'viewer' },
    } as ReturnType<typeof authContext.useOptionalAuth>)
    const response = mockAnalyzeResponse(false)
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockResolvedValue(response)
    const check = vi.spyOn(aiIntakeService, 'checkNearbyForReview').mockResolvedValue(
      mockAnalyzeResponse().nearby_incident ?? null)
    render(<MemoryRouter><SubmitGrievancePage /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText(/No water supply in our area/i), {
      target: { value: 'Water leakage at the college' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    const field = await screen.findByDisplayValue('Kothrud')
    await user.clear(field)
    await user.type(field, 'Vishnupuri')
    expect(check).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    expect(check).toHaveBeenCalledWith(expect.objectContaining({
      location: expect.objectContaining({ village_or_city: 'Vishnupuri' }),
    }), expect.any(AbortSignal))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Vishnupuri')
    expect(screen.getByRole('button', { name: 'Raise New Grievance' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Join Existing Grievance' }))
    expect(screen.getByText('Review Your Submission')).toBeInTheDocument()
    expect(screen.getByText(/Following Nearby Incident/i)).toBeInTheDocument()
  })

  it('cancels analysis on edits and never searches while typing', async () => {
    const user = userEvent.setup()
    const analysis = vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI')
      .mockImplementation(() => new Promise(() => {}))
    render(<MemoryRouter><SubmitGrievancePage /></MemoryRouter>)
    const field = screen.getByPlaceholderText(/No water supply in our area/i)
    fireEvent.change(field, { target: { value: 'Water pipeline leak on Main Road' } })
    expect(analysis).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await user.type(field, ' East')
    expect(analysis.mock.calls[0][1]?.aborted).toBe(true)
    expect(analysis).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('dismisses a suggestion without submitting', async () => {
    const user = userEvent.setup()
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockResolvedValue(mockAnalyzeResponse(true))
    render(<MemoryRouter><SubmitGrievancePage /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText(/No water supply in our area/i), {
      target: { value: 'Water pipeline leak on Main Road' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Water pipeline leak in Ward 4')).toBeInTheDocument()
  })

  it('displays nearby incident card, supports Follow/Clear/Raise New Grievance, and invalidates on edits', async () => {
    const user = userEvent.setup()
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockResolvedValue(mockAnalyzeResponse(true))

    render(
      <MemoryRouter>
        <SubmitGrievancePage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText(/No water supply in our area/i), {
      target: { value: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))

    await waitFor(() => {
      expect(
        screen.getByText(/Someone has already reported a similar issue/i),
      ).toBeInTheDocument()
    })

    expect(screen.getByRole('dialog', { name: 'A similar grievance already exists nearby' })).toBeInTheDocument()
    expect(screen.getByText('Pipeline leakage')).toBeInTheDocument()
    expect(screen.queryByText('CLU-2026-000101')).not.toBeInTheDocument()
    // Privacy check: card shows safe fields only
    expect(screen.getByText('Haveli, Pune')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()

    // Select Follow, Clear Selection, then Raise New Grievance
    await user.click(screen.getByRole('button', { name: /Follow This Grievance/i }))
    expect(
      screen.getByText(/Following Nearby Incident \(Independent Grievance ID Still Issued\)/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Clear Selection/i }))
    expect(
      screen.queryByText(/Following Nearby Incident/i),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Raise New Grievance/i }))
    expect(screen.getByText(/Filing Independently/i)).toBeInTheDocument()

    // Editing title invalidates stale suggestion
    const titleInput = screen.getByDisplayValue('Water pipeline leak in Ward 4')
    await user.type(titleInput, ' edited')
    expect(
      screen.queryByText(/Someone has already reported a similar issue/i),
    ).not.toBeInTheDocument()
  })

  it('submits Follow This Grievance with follow_cluster_id and displays independent ID and linked card', async () => {
    const user = userEvent.setup()
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockResolvedValue(mockAnalyzeResponse(true))
    const createSpy = vi.spyOn(grievanceService, 'createGrievance').mockResolvedValue({
      grievance_id: 'GG-2026-000777',
      title: 'Water pipeline leak in Ward 4',
      description: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.',
      language: 'English',
      category: 'Water Supply',
      subcategory: 'Pipeline leakage',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
      urgency: 'medium',
      severity: 'medium',
      affected_population: null,
      assigned_department: 'Water Supply Department',
      status: 'triaged',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: true,
      followed_cluster_id: 'CLU-2026-000101',
      follow_cluster_status: 'linked',
      linked_incident: {
        cluster_id: 'CLU-2026-000101',
        category: 'Water Supply',
        district: 'Pune',
        taluka: 'Haveli',
        status: 'active',
        affected_grievances_count: 3,
        progress_summary: 'Active Water Supply incident in Haveli, Pune is under department review.',
        updated_at: '2026-12-21T10:00:00Z',
      },
      created_at: '2026-12-21T10:00:00Z',
      updated_at: '2026-12-21T10:00:00Z',
    })

    render(
      <MemoryRouter>
        <SubmitGrievancePage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText(/No water supply in our area/i), {
      target: { value: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Follow This Grievance/i })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Follow This Grievance/i }))

    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Review Complaint/i })).toBeEnabled()
    })
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({ follow_cluster_id: 'CLU-2026-000101' }),
        expect.any(String),
      )
      expect(screen.getByText('GG-2026-000777')).toBeInTheDocument()
      expect(screen.getByText(/Linked Nearby Incident Progress/i)).toBeInTheDocument()
    })
  })

  it('submits Raise New Grievance without follow_cluster_id and shows fallback message when linking fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockResolvedValue(mockAnalyzeResponse(true))
    const createSpy = vi
      .spyOn(grievanceService, 'createGrievance')
      .mockResolvedValueOnce({
        grievance_id: 'GG-2026-000778',
        title: 'Water pipeline leak in Ward 4',
        description: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.',
        language: 'English',
        category: 'Water Supply',
        location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
        urgency: 'medium',
        severity: 'medium',
        affected_population: null,
        assigned_department: 'Water Supply Department',
        status: 'triaged',
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: true,
        created_at: '2026-12-21T10:00:00Z',
        updated_at: '2026-12-21T10:00:00Z',
      })
      .mockResolvedValueOnce({
        grievance_id: 'GG-2026-000779',
        title: 'Water pipeline leak in Ward 4',
        description: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.',
        language: 'English',
        category: 'Water Supply',
        location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
        urgency: 'medium',
        severity: 'medium',
        affected_population: null,
        assigned_department: 'Water Supply Department',
        status: 'submitted',
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: true,
        follow_cluster_status: 'failed',
        follow_cluster_message:
          'Your grievance was filed independently with its own tracking ID, but the selected incident is no longer active.',
        created_at: '2026-12-21T10:05:00Z',
        updated_at: '2026-12-21T10:05:00Z',
      })

    render(
      <MemoryRouter>
        <SubmitGrievancePage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText(/No water supply in our area/i), {
      target: { value: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Raise New Grievance/i })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Raise New Grievance/i }))
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Review Complaint/i })).toBeEnabled()
    })
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))

    await waitFor(() => {
      expect(createSpy.mock.calls[0][0].follow_cluster_id).toBeUndefined()
      expect(createSpy.mock.calls[0][0].file_independently).toBe(true)
      expect(screen.getByText('GG-2026-000778')).toBeInTheDocument()
    })

    // Second submission simulates Follow failing cleanly while keeping independent ID
    await user.click(screen.getByRole('button', { name: /Submit Another Grievance/i }))
    fireEvent.change(screen.getByPlaceholderText(/No water supply in our area/i), {
      target: { value: 'Water pipeline leaking near Ward 4 in Haveli Pune for three days.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Follow This Grievance/i })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Follow This Grievance/i }))
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Review Complaint/i })).toBeEnabled()
    })
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))

    await waitFor(() => {
      expect(screen.getByText('GG-2026-000779')).toBeInTheDocument()
      expect(
        screen.getByText(/filed independently with its own tracking ID/i),
      ).toBeInTheDocument()
    })
  })

  it('displays linked incident progress on CitizenTrackPage while preserving Confirm/Dispute controls', async () => {
    vi.spyOn(roleWorkspaceService, 'fetchCitizenGrievanceDetail').mockResolvedValue({
      grievance_id: 'GG-2026-000800',
      title: 'Water pipe burst',
      description: 'Leaking near market.',
      language: 'English',
      category: 'Water Supply',
      assigned_department: 'Water Supply Department',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
      priority: 'high',
      status: 'pending_citizen_confirmation',
      submission_date: '2026-12-21T08:00:00Z',
      created_at: '2026-12-21T08:00:00Z',
      updated_at: '2026-12-21T10:00:00Z',
      resolution_note: 'Main valve repaired.',
      followed_cluster_id: 'CLU-2026-000101',
      linked_incident: {
        cluster_id: 'CLU-2026-000101',
        category: 'Water Supply',
        district: 'Pune',
        taluka: 'Haveli',
        status: 'resolved',
        affected_grievances_count: 4,
        progress_summary:
          'Clustered Water Supply incident in Haveli, Pune was marked resolved; your individual grievance still follows its own review and confirmation.',
        updated_at: '2026-12-21T10:00:00Z',
      },
    })

    render(
      <MemoryRouter initialEntries={['/citizen/track?id=GG-2026-000800']}>
        <LanguageProvider>
          <Routes>
            <Route path="/citizen/track" element={<CitizenTrackPage />} />
          </Routes>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText(/Linked Nearby Incident Progress/i)).toBeInTheDocument()
      expect(screen.getByText(/Related Reports: 4/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Confirm Resolution/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Dispute Resolution/i })).toBeInTheDocument()
    })
  })
})
