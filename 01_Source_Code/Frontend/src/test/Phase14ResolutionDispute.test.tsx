import * as client from '../services/apiClient'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { GrievancesPage } from '../pages/GrievancesPage'
import { CitizenTrackPage } from '../pages/citizen/CitizenTrackPage'
import * as grievanceService from '../services/grievanceService'
import * as roleWorkspaceService from '../services/roleWorkspaceService'

describe('Phase 14 Citizen-Verified Resolution, Dispute & Modal View', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('allows citizen to confirm or dispute a pending_citizen_confirmation grievance on CitizenTrackPage', async () => {
    const user = userEvent.setup()

    vi.spyOn(roleWorkspaceService, 'fetchCitizenGrievanceDetail').mockResolvedValue({
      grievance_id: 'GG-2026-000140',
      title: 'Broken water pipe',
      description: 'Pipe leaking near school.',
      language: 'English',
      category: 'Water Supply',
      assigned_department: 'Water Works Department',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
      priority: 'high',
      status: 'pending_citizen_confirmation',
      submission_date: '2026-12-18T08:00:00Z',
      created_at: '2026-12-18T08:00:00Z',
      updated_at: '2026-12-18T10:00:00Z',
      resolution_note: 'Valve replaced and checked.',
      resolution_proposed_by_name: 'Officer A',
      resolution_proposed_at: '2026-12-18T10:00:00Z',
      citizen_confirmation_status: 'pending',
    })

    const disputeSpy = vi
      .spyOn(roleWorkspaceService, 'disputeCitizenResolution')
      .mockResolvedValue({
        grievance_id: 'GG-2026-000140',
        title: 'Broken water pipe',
        description: 'Pipe leaking near school.',
        language: 'English',
        category: 'Water Supply',
        assigned_department: 'Water Works Department',
        location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
        urgency: 'high',
        severity: 'high',
        affected_population: null,
        priority: 'high',
        status: 'escalated',
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: false,
        created_at: '2026-12-18T08:00:00Z',
        updated_at: '2026-12-18T11:00:00Z',
        reopened_count: 1,
        dispute_reason: 'Leakage resumed after two hours.',
      })

    render(
      <MemoryRouter initialEntries={['/citizen/track?id=GG-2026-000140']}>
        <LanguageProvider>
          <Routes>
            <Route path="/citizen/track" element={<CitizenTrackPage />} />
          </Routes>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Resolution Awaiting Your Confirmation')).toBeInTheDocument()
      expect(screen.getByText('Valve replaced and checked.')).toBeInTheDocument()
    })

    // Open Dispute form and submit reason
    await user.click(screen.getByRole('button', { name: /Dispute Resolution/i }))
    const reasonInput = screen.getByPlaceholderText(/Explain why the issue is still unresolved/i)
    await user.type(reasonInput, 'Leakage resumed after two hours.')
    await user.click(screen.getByRole('button', { name: /Submit Dispute & Reopen/i }))

    await waitFor(() => {
      expect(disputeSpy).toHaveBeenCalledWith('GG-2026-000140', {
        dispute_reason: 'Leakage resumed after two hours.',
        additional_explanation: undefined,
      })
      expect(
        screen.getByText(/Your dispute has been recorded\. The original grievance has been reopened and escalated\./i),
      ).toBeInTheDocument()
    })
  })

  it('opens GrievancesPage View details in a centered modal popup with resolution proposal form', async () => {
    const user = userEvent.setup()

    const mockGrievance: grievanceService.Grievance = {
      grievance_id: 'GG-2026-000141',
      title: 'Streetlight outage',
      description: 'Lights off in Sector 5.',
      language: 'English',
      category: 'Street Lighting',
      assigned_department: 'Electrical Department',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Baner' },
      urgency: 'medium',
      severity: 'medium',
      affected_population: null,
      priority: 'medium',
      status: 'in_review',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: false,
      created_at: '2026-12-18T08:00:00Z',
      updated_at: '2026-12-18T09:00:00Z',
    }

    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [mockGrievance],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(mockGrievance)
    const pipe = { key: 'Pipe', owner: 'D002', status: 'open', blocked_by: [], history: [], deadline: mockGrievance.created_at }
    const taskApi = vi.spyOn(client, 'apiGet')
    taskApi.mockImplementation(async path => {
      if (path.includes('/case-workflows/')) return { revision: 1, tasks: [pipe] }
      throw Error('No extra data')
    })
    vi.spyOn(client, 'apiPost').mockResolvedValue({ revision: 2, tasks: [{ ...pipe, status: 'done' }] })
    const proposeSpy = vi
      .spyOn(grievanceService, 'proposeGrievanceResolution')
      .mockResolvedValue({
        ...mockGrievance,
        status: 'pending_citizen_confirmation',
        resolution_note: 'Replaced faulty LED driver.',
      })

    render(
      <MemoryRouter initialEntries={['/app/grievances']}>
        <LanguageProvider>
          <GrievancesPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('GG-2026-000141')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Inspect GG-2026-000141' }))

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.getByText('Grievance Record · GG-2026-000141')).toBeInTheDocument()
    })

    expect(await screen.findByText(/Resolution and closure blocked by Pipe/)).toHaveTextContent('D002')
    expect(screen.getByRole('button', { name: /Submit Resolution Proposal/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Mark resolved/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Complete Pipe' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Mark resolved/i })).toBeEnabled())
    await user.type(
      screen.getByPlaceholderText(/Describe the resolution actions taken/i),
      'Replaced faulty LED driver.',
    )
    await user.click(screen.getByRole('button', { name: /Submit Resolution Proposal/i }))

    await waitFor(() => {
      expect(proposeSpy).toHaveBeenCalledWith('GG-2026-000141', {
        resolution_remarks: 'Replaced faulty LED driver.',
      })
      expect(
        screen.getByText('Resolution proposal sent for citizen confirmation.'),
      ).toBeInTheDocument()
    })
  })
})
