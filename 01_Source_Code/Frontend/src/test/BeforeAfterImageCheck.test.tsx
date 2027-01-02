import * as client from '../services/apiClient'
vi.mock('../services/healthService', () => ({ fetchHealthStatus: async () => ({ evidence_storage_enabled: false }) }))
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CitizenResolutionPanel } from '../components/CitizenResolutionPanel'
import { LanguageProvider } from '../contexts/LanguageContext'
import { GrievancesPage } from '../pages/GrievancesPage'
import { DepartmentGrievancesPage } from '../pages/department/DepartmentGrievancesPage'
import * as explainabilityService from '../services/explainabilityService'
import * as grievanceService from '../services/grievanceService'
import type { Grievance, GrievanceAttachment } from '../services/grievanceService'
import * as imageAttachmentService from '../services/imageAttachment'
import * as roleWorkspaceService from '../services/roleWorkspaceService'

function makeAttachment(id: string, filename: string): GrievanceAttachment {
  return {
    id,
    filename,
    mime_type: 'image/jpeg',
    data_base64: 'ZmFrZS1pbWFnZS1ieXRlcw==',
    size_bytes: 16,
  }
}

function makePendingGrievance(overrides: Partial<Grievance> = {}): Grievance {
  return {
    grievance_id: 'GG-2026-000501',
    title: 'Pothole near school gate',
    description: 'Deep pothole blocking traffic.',
    language: 'English',
    category: 'Roads',
    assigned_department: 'Public Works Department',
    location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
    urgency: 'high',
    severity: 'high',
    affected_population: 200,
    status: 'pending_citizen_confirmation',
    is_sensitive: false,
    identity_hiding_required: false,
    auto_resolution_allowed: false,
    created_at: '2026-12-19T08:00:00Z',
    updated_at: '2026-12-19T10:00:00Z',
    resolution_note: 'Filled pothole and resurfaced road.',
    resolution_proposed_by_name: 'PWD Engineer',
    resolution_proposed_at: '2026-12-19T10:00:00Z',
    attachments: [makeAttachment('before-1', 'before-pothole.jpg')],
    resolution_attachments: [makeAttachment('after-1', 'after-repaired.jpg')],
    ...overrides,
  }
}

describe('Before/After Image Check Frontend Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(client, 'apiGet').mockImplementation(async path => {
      if (path.includes('/case-workflows/')) return { revision: 0, tasks: [] }
      throw Error('Optional data unavailable')
    })
    window.localStorage.clear()
  })

  it('displays before/after photos, completed AI check with disclaimer, and preserves citizen Confirm/Dispute controls', async () => {
    const user = userEvent.setup()
    const onUpdated = vi.fn()
    const confirmSpy = vi
      .spyOn(roleWorkspaceService, 'confirmCitizenResolution')
      .mockResolvedValue({
        ...makePendingGrievance(),
        status: 'closed',
        citizen_confirmation_status: 'confirmed',
      })

    const grievance = makePendingGrievance({
      resolution_image_check: {
        status: 'completed',
        same_location_likelihood: 'high',
        apparent_fix_likelihood: 'medium',
        reasoning: 'Same roadside wall visible; pothole surface appears freshly patched.',
        disclaimer: 'AI-suggested, not verified',
        before_count: 1,
        after_count: 1,
      },
    })

    render(
      <LanguageProvider>
        <CitizenResolutionPanel grievance={grievance} onUpdated={onUpdated} />
      </LanguageProvider>,
    )

    expect(screen.getByAltText('before-pothole.jpg')).toBeInTheDocument()
    expect(screen.getByAltText('after-repaired.jpg')).toBeInTheDocument()
    expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.getByText('Medium')).toBeInTheDocument()
    expect(
      screen.getByText('Same roadside wall visible; pothole surface appears freshly patched.'),
    ).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /Dispute Resolution/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Confirm Resolution/i }))
    await user.click(screen.getByRole('button', { name: /Yes, Confirm & Close/i }))

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith('GG-2026-000501')
      expect(onUpdated).toHaveBeenCalled()
    })
  })

  it('handles skipped, unavailable, and missing assessments safely with disclaimer', () => {
    const skippedGrievance = makePendingGrievance({
      resolution_attachments: [],
      resolution_image_check: {
        status: 'skipped',
        same_location_likelihood: 'uncertain',
        apparent_fix_likelihood: 'uncertain',
        reasoning: 'Skipped because both before and after photos are required for comparison.',
        disclaimer: 'AI-suggested, not verified',
        before_count: 1,
        after_count: 0,
      },
    })

    const { rerender } = render(
      <LanguageProvider>
        <CitizenResolutionPanel grievance={skippedGrievance} onUpdated={vi.fn()} />
      </LanguageProvider>,
    )
    expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
    expect(
      screen.getByText('Skipped because both before and after photos are required for comparison.'),
    ).toBeInTheDocument()

    rerender(
      <LanguageProvider>
        <CitizenResolutionPanel
          grievance={makePendingGrievance({
            resolution_image_check: {
              status: 'unavailable',
              same_location_likelihood: 'uncertain',
              apparent_fix_likelihood: 'uncertain',
              reasoning: 'Automated visual comparison is currently unavailable.',
              disclaimer: 'AI-suggested, not verified',
              before_count: 1,
              after_count: 1,
              error_code: 'GeminiTimeoutError',
            },
          })}
          onUpdated={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
    expect(
      screen.getByText(/Automated visual comparison was unavailable\. Citizen review remains required\./i),
    ).toBeInTheDocument()

    rerender(
      <LanguageProvider>
        <CitizenResolutionPanel
          grievance={makePendingGrievance({ resolution_image_check: null })}
          onUpdated={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
    expect(
      screen.getByText(/No automated before\/after visual comparison is available for this proposal\./i),
    ).toBeInTheDocument()
  })

  it('renders localized Hindi and Marathi labels while preserving AI-suggested, not verified', () => {
    const grievance = makePendingGrievance({
      resolution_image_check: {
        status: 'completed',
        same_location_likelihood: 'high',
        apparent_fix_likelihood: 'uncertain',
        reasoning: 'Wall matches, lighting differs.',
        disclaimer: 'AI-suggested, not verified',
        before_count: 1,
        after_count: 1,
      },
    })

    window.localStorage.setItem('gg_ui_language_v1', 'hi')
    const { unmount } = render(
      <LanguageProvider>
        <CitizenResolutionPanel grievance={grievance} onUpdated={vi.fn()} />
      </LanguageProvider>,
    )
    expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
    expect(screen.getByText('उच्च')).toBeInTheDocument()
    expect(screen.getByText('अनिश्चित')).toBeInTheDocument()
    unmount()

    window.localStorage.setItem('gg_ui_language_v1', 'mr')
    render(
      <LanguageProvider>
        <CitizenResolutionPanel grievance={grievance} onUpdated={vi.fn()} />
      </LanguageProvider>,
    )
    expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
    expect(screen.getByText('आधी / नंतर दृश्य तपासणी')).toBeInTheDocument()
  })

  it('lets department user attach an after photo and propose resolution via proposeDepartmentResolution', async () => {
    const user = userEvent.setup()
    const inReviewGrievance = makePendingGrievance({
      status: 'in_review',
      resolution_note: null,
      resolution_attachments: [],
      resolution_image_check: null,
    })
    const proposedGrievance = makePendingGrievance({
      resolution_image_check: {
        status: 'completed',
        same_location_likelihood: 'high',
        apparent_fix_likelihood: 'high',
        reasoning: 'Same street lamp visible and road surface restored.',
        disclaimer: 'AI-suggested, not verified',
        before_count: 1,
        after_count: 1,
      },
    })

    vi.spyOn(roleWorkspaceService, 'fetchDepartmentTeam').mockResolvedValue({
      department_id: 'D001',
      members: [],
      total: 0,
    })
    vi.spyOn(roleWorkspaceService, 'fetchDepartmentGrievances').mockResolvedValue({
      items: [inReviewGrievance],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    })
    vi.spyOn(explainabilityService, 'fetchGrievanceExplainability').mockRejectedValue(new Error('skip'))
    const afterAttachment = makeAttachment('after-upload-1', 'after-fix.jpg')
    vi.spyOn(imageAttachmentService, 'createImageAttachment').mockResolvedValue(afterAttachment)
    const proposeSpy = vi
      .spyOn(roleWorkspaceService, 'proposeDepartmentResolution')
      .mockResolvedValue(proposedGrievance)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <DepartmentGrievancesPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Manage/i })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Manage/i }))

    const fileInput = screen.getByLabelText('Photos') as HTMLInputElement
    const file = new File(['after'], 'after-fix.jpg', { type: 'image/jpeg' })
    await user.upload(fileInput, file)

    await waitFor(() => {
      expect(screen.getByAltText('after-fix.jpg')).toBeInTheDocument()
    })

    const remarksBox = screen.getByPlaceholderText(/Describe the resolution actions taken/i)
    await user.type(remarksBox, 'Resurfaced the damaged road patch.')
    await user.click(screen.getByRole('button', { name: /Submit Resolution Proposal/i }))

    await waitFor(() => {
      expect(proposeSpy).toHaveBeenCalledWith('GG-2026-000501', {
        resolution_remarks: 'Resurfaced the damaged road patch.',
        attachments: [afterAttachment],
      })
      expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
      expect(
        screen.getByText('Same street lamp visible and road surface restored.'),
      ).toBeInTheDocument()
    })
  })

  it('lets officer attach an after photo on GrievancesPage and displays AI check in the modal', async () => {
    const user = userEvent.setup()
    const inReviewGrievance = makePendingGrievance({
      status: 'in_review',
      resolution_note: null,
      resolution_attachments: [],
      resolution_image_check: null,
    })
    const proposedGrievance = makePendingGrievance({
      resolution_image_check: {
        status: 'completed',
        same_location_likelihood: 'medium',
        apparent_fix_likelihood: 'high',
        reasoning: 'Roadway corner matches; repaired patch is visible.',
        disclaimer: 'AI-suggested, not verified',
        before_count: 1,
        after_count: 1,
      },
    })

    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [inReviewGrievance],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    })
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(inReviewGrievance)
    vi.spyOn(explainabilityService, 'fetchGrievanceExplainability').mockRejectedValue(
      new Error('skip'),
    )
    const afterAttachment = makeAttachment('officer-after-1', 'officer-after.jpg')
    vi.spyOn(imageAttachmentService, 'createImageAttachment').mockResolvedValue(afterAttachment)
    const proposeSpy = vi
      .spyOn(grievanceService, 'proposeGrievanceResolution')
      .mockResolvedValue(proposedGrievance)

    render(
      <MemoryRouter initialEntries={['/app/grievances']}>
        <LanguageProvider>
          <GrievancesPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Inspect GG-2026-000501' })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Inspect GG-2026-000501' }))

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    const fileInput = screen.getByLabelText('Photos') as HTMLInputElement
    const file = new File(['officer-after'], 'officer-after.jpg', { type: 'image/jpeg' })
    await user.upload(fileInput, file)

    await waitFor(() => {
      expect(screen.getByAltText('officer-after.jpg')).toBeInTheDocument()
    })

    const remarksBox = screen.getByPlaceholderText(/Describe the resolution actions taken/i)
    await user.type(remarksBox, 'Completed road resurfacing.')
    await user.click(screen.getByRole('button', { name: /Submit Resolution Proposal/i }))

    await waitFor(() => {
      expect(proposeSpy).toHaveBeenCalledWith('GG-2026-000501', {
        resolution_remarks: 'Completed road resurfacing.',
        attachments: [afterAttachment],
      })
      expect(screen.getByText('AI-suggested, not verified')).toBeInTheDocument()
      expect(
        screen.getByText('Roadway corner matches; repaired patch is visible.'),
      ).toBeInTheDocument()
    })
  })
})
