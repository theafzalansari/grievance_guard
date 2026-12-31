import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../services/apiClient'
import { AIImageDetectionCard } from '../components/AIImageDetectionCard'
import { LanguageProvider } from '../contexts/LanguageContext'
import { GrievancesPage } from '../pages/GrievancesPage'
import * as explainabilityService from '../services/explainabilityService'
import * as grievanceService from '../services/grievanceService'
import type { AIImageDetectionResponse, Grievance, GrievanceAttachment } from '../services/grievanceService'

// This officer-only test does not exercise the citizen offline store.
vi.mock('../continuity/store', () => ({ signOutContinuity: vi.fn() }))

function makeAttachment(id: string, filename: string): GrievanceAttachment {
  return {
    id,
    filename,
    mime_type: 'image/jpeg',
    data_base64: 'ZmFrZS1pbWFnZS1ieXRlcw==',
    size_bytes: 16,
  }
}

function makeOfficerGrievance(overrides: Partial<Grievance> = {}): Grievance {
  return {
    grievance_id: 'GG-2026-000612',
    title: 'Pipeline leak on Station Road',
    description: 'Continuous water leakage near intersection.',
    language: 'English',
    category: 'Water Supply',
    assigned_department: 'Water Supply Department',
    location: { district: 'Pune', taluka: 'Mulshi', village_or_city: 'Paud' },
    urgency: 'high',
    severity: 'high',
    affected_population: 150,
    status: 'pending_citizen_confirmation',
    is_sensitive: false,
    identity_hiding_required: false,
    auto_resolution_allowed: true,
    attachments: [makeAttachment('c-1', 'citizen-leak.jpg')],
    resolution_attachments: [makeAttachment('r-1', 'after-repair.jpg')],
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

describe('AI Image Detection Officer Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('displays Suspicious, No strong AI-generation signals, Uncertain, Screening unavailable and disclaimer', async () => {
    const response: AIImageDetectionResponse = {
      grievance_id: 'GG-2026-000612',
      feature_enabled: true,
      screening_skipped_for_privacy: false,
      disclaimer: 'AI-suggested, not verified',
      metadata_provenance_note:
        'Metadata and C2PA provenance checks are unavailable because browser uploads re-encode images to protect citizen privacy.',
      complaint_images: [
        {
          attachment_id: 'c-1',
          filename: 'citizen-leak.jpg',
          source: 'complaint',
          image_hash: 'hash-c1',
          status: 'completed',
          verdict: 'suspicious',
          reasoning: 'Unnatural geometry observed near curb.',
          disclaimer: 'AI-suggested, not verified',
        },
        {
          attachment_id: 'c-2',
          filename: 'citizen-angle.jpg',
          source: 'complaint',
          image_hash: 'hash-c2',
          status: 'completed',
          verdict: 'uncertain',
          reasoning: 'Insufficient detail in low light.',
          disclaimer: 'AI-suggested, not verified',
        },
      ],
      resolution_images: [
        {
          attachment_id: 'r-1',
          filename: 'after-repair.jpg',
          source: 'resolution',
          image_hash: 'hash-r1',
          status: 'completed',
          verdict: 'no_strong_signals',
          reasoning: 'Consistent textures and natural daylight.',
          disclaimer: 'AI-suggested, not verified',
        },
        {
          attachment_id: 'r-2',
          filename: 'after-close.jpg',
          source: 'resolution',
          image_hash: 'hash-r2',
          status: 'unavailable',
          verdict: 'uncertain',
          reasoning: 'Automated image screening is unavailable for this image.',
          disclaimer: 'AI-suggested, not verified',
        },
      ],
      generated_at: '2026-12-20T10:05:00Z',
    }

    vi.spyOn(grievanceService, 'fetchGrievanceImageDetection').mockResolvedValue(response)

    render(
      <LanguageProvider>
        <AIImageDetectionCard
          grievanceId="GG-2026-000612"
          hasComplaintImages
          hasResolutionImages
        />
      </LanguageProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('AI-suggested, not verified.')).toBeInTheDocument()
      expect(screen.getByText('Suspicious')).toBeInTheDocument()
      expect(screen.getByText('No strong AI-generation signals')).toBeInTheDocument()
      expect(screen.getByText('Uncertain')).toBeInTheDocument()
      expect(screen.getByText('Screening unavailable')).toBeInTheDocument()
    })

    expect(screen.getByText('Unnatural geometry observed near curb.')).toBeInTheDocument()
    expect(screen.getByText('Consistent textures and natural daylight.')).toBeInTheDocument()
  })

  it('degrades safely to Screening unavailable with disclaimer when API fails', async () => {
    vi.spyOn(grievanceService, 'fetchGrievanceImageDetection').mockRejectedValue(
      new Error('Service unavailable'),
    )

    render(
      <LanguageProvider>
        <AIImageDetectionCard grievanceId="GG-2026-000612" hasComplaintImages />
      </LanguageProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Screening unavailable')).toBeInTheDocument()
    })
    expect(screen.getByText('AI-suggested, not verified.')).toBeInTheDocument()
  })

  it('reviews storage-only photos before confirmation with AI screening disabled', async () => {
    const user = userEvent.setup()
    const image = {
      evidence_id: 'synthetic', evidence_type: 'image', storage_path: 'private/example.png',
      storage_backend: 'supabase', mime_type: 'image/png', size_bytes: 100,
      original_filename: 'example.png', uploaded_at: '2026-12-20T10:00:00Z',
    } as const
    const item = makeOfficerGrievance({
      attachments: [], resolution_attachments: [], status: 'in_review', complaint_evidence: [image],
    })
    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [item], total: 1, page: 1, page_size: 12, total_pages: 1,
    })
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(item)
    vi.spyOn(grievanceService, 'fetchAssignableStaff').mockResolvedValue({ items: [], total: 0 })
    vi.spyOn(explainabilityService, 'fetchGrievanceExplainability').mockRejectedValue(new Error('skip'))
    const get = vi.spyOn(api, 'apiGet').mockImplementation(async path => {
      if (path.endsWith('/field-review')) return {
        policy: { evidence_mode: 'demo' },
        result: { outcome: 'request_more_evidence', uncertainty_flags: ['image_unavailable'] },
      }
      throw new Error('offline')
    })
    render(<MemoryRouter><LanguageProvider><GrievancesPage /></LanguageProvider></MemoryRouter>)
    await user.click(await screen.findByRole('button', { name: 'Inspect GG-2026-000612' }))
    await user.click(await screen.findByRole('button', { name: 'Review first evidence pair' }))
    expect(get).toHaveBeenCalledWith('/api/v1/grievances/GG-2026-000612/field-review')
    expect(await screen.findByText('Request more evidence')).toBeInTheDocument()
    expect(screen.getByText('Image unavailable')).toBeInTheDocument()
  })

  it('renders AIImageDetectionCard inside GrievancesPage officer detail modal', async () => {
    const user = userEvent.setup()
    const item = makeOfficerGrievance()

    vi.spyOn(grievanceService, 'fetchGrievances').mockResolvedValue({
      items: [item],
      total: 1,
      page: 1,
      page_size: 12,
      total_pages: 1,
    })
    vi.spyOn(grievanceService, 'fetchGrievanceById').mockResolvedValue(item)
    vi.spyOn(grievanceService, 'fetchAssignableStaff').mockResolvedValue({ items: [], total: 0 })
    vi.spyOn(explainabilityService, 'fetchGrievanceExplainability').mockRejectedValue(
      new Error('skip'),
    )
    const detectionSpy = vi
      .spyOn(grievanceService, 'fetchGrievanceImageDetection')
      .mockResolvedValue({
        grievance_id: 'GG-2026-000612',
        feature_enabled: true,
        screening_skipped_for_privacy: false,
        disclaimer: 'AI-suggested, not verified',
        metadata_provenance_note:
          'Metadata and C2PA provenance checks are unavailable because browser uploads re-encode images to protect citizen privacy.',
        complaint_images: [
          {
            attachment_id: 'c-1',
            filename: 'citizen-leak.jpg',
            source: 'complaint',
            image_hash: 'hash-c1',
            status: 'completed',
            verdict: 'suspicious',
            reasoning: 'Synthetic surface artifacts noticed.',
            disclaimer: 'AI-suggested, not verified',
          },
        ],
        resolution_images: [],
        generated_at: '2026-12-20T10:05:00Z',
      })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <GrievancesPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Inspect GG-2026-000612' })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Inspect GG-2026-000612' }))

    await waitFor(() => {
      expect(detectionSpy).toHaveBeenCalledWith('GG-2026-000612', expect.any(AbortSignal))
      expect(screen.getByText('AI Image Authenticity Screening')).toBeInTheDocument()
      expect(screen.getByText('Suspicious')).toBeInTheDocument()
      expect(screen.getByText('AI-suggested, not verified.')).toBeInTheDocument()
    })
  })
})
