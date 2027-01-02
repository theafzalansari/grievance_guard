import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EvidenceUploadInput } from '../components/EvidenceUploadInput'
import { EvidenceViewerSection } from '../components/EvidenceViewerSection'
import { GlassBoxCaseCard } from '../components/GlassBoxCaseCard'
import { LanguageProvider } from '../contexts/LanguageContext'
import * as evidenceMedia from '../services/evidenceMedia'
import * as explainabilityService from '../services/explainabilityService'
import type { GlassBoxCaseCard as GlassBoxResponse } from '../services/explainabilityService'
import * as grievanceService from '../services/grievanceService'

vi.mock('../components/TaskBoard', () => ({ TaskBoard: () => null }))
vi.mock('../components/DecisionTimeline', () => ({ DecisionTimeline: () => null }))
vi.mock('../components/animated/ChainOfThought', () => ({ ChainOfThought: () => null }))

const VERIFIED_RESPONSE: grievanceService.EvidencePrecheckResponse = {
  status: 'verified_camera',
  is_real_camera: true,
  captured_at: '2026-12-30T10:00:00+00:00',
  uploaded_at: '2026-12-30T12:00:00+00:00',
  camera_make: 'Example Maker',
  camera_model: 'Example Model',
  is_duplicate: false,
  checks: {
    format_valid: true,
    has_camera_make_model: true,
    has_camera_settings: true,
    has_capture_time: true,
    within_age_limit: true,
    no_editing_software: true,
    not_duplicate: true,
  },
  reasons: [],
}

const REJECTED_RESPONSE: grievanceService.EvidencePrecheckResponse = {
  status: 'rejected',
  is_real_camera: false,
  captured_at: null,
  uploaded_at: '2026-12-30T12:00:00+00:00',
  camera_make: null,
  camera_model: null,
  is_duplicate: false,
  checks: {
    format_valid: true,
    has_camera_make_model: false,
    has_camera_settings: false,
    has_capture_time: false,
    within_age_limit: false,
    no_editing_software: true,
    not_duplicate: true,
  },
  reasons: [
    'Camera details (device make/model or exposure settings) are missing.',
    'Original camera capture time is missing.',
  ],
}

const REJECTED_INTEGRITY_REPORT: grievanceService.EvidenceIntegrityReport = {
  ...REJECTED_RESPONSE,
  trust_level: 'suspicious',
  trust_score: 0,
  age_hours: null,
  max_age_hours: 120,
  original_time: null,
  modified_time: null,
  server_received_at: '2026-12-30T12:00:00+00:00',
  source_flags: [],
  phash: '0123456789abcdef',
  sha256: 'a'.repeat(64),
  recycled_match: false,
  capture_source: 'gallery_upload',
  max_age_policy: { auto_approval_blocked: true },
}

describe('Evidence integrity UI (strict camera verification)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('shows Not a Verified Camera Photo and plain-language reasons without guessed labels', async () => {
    vi.spyOn(grievanceService, 'fetchGrievanceEvidenceUrls').mockResolvedValue({
      grievance_id: 'GG-2026-000001',
      generated_at: '2026-12-30T12:00:00Z',
      items: [
        {
          evidence_id: 'EVD-1',
          source: 'complaint',
          evidence_type: 'image',
          mime_type: 'image/jpeg',
          original_filename: 'random.jpg',
          size_bytes: 4096,
          signed_url: 'https://example.test/evidence.jpg',
          expires_in_seconds: 300,
        },
      ],
    })

    const { container } = render(
      <LanguageProvider>
        <EvidenceViewerSection
          grievanceId="GG-2026-000001"
          scope="grievances"
          complaintEvidence={[
            {
              evidence_id: 'EVD-1',
              storage_path: 'complaints/GG-2026-000001/image.jpg',
              storage_backend: 'supabase',
              original_filename: 'random.jpg',
              mime_type: 'image/jpeg',
              size_bytes: 4096,
              evidence_type: 'image',
              uploaded_at: '2026-12-30T12:00:00Z',
              integrity_report: REJECTED_INTEGRITY_REPORT,
            },
          ]}
        />
      </LanguageProvider>,
    )

    expect(await screen.findByText('Not a Verified Camera Photo')).toBeInTheDocument()
    expect(screen.getByText(/Original camera capture time is missing\./)).toBeInTheDocument()
    expect(screen.getByText(/Captured:\s*Unavailable/)).toBeInTheDocument()
    expect(screen.getByText(/Uploaded:/)).toBeInTheDocument()
    expect(container.textContent?.toLowerCase()).not.toMatch(/whatsapp|screenshot|downloaded/)
  })

  it('shows Not a Verified Camera Photo in the officer Glass-Box case card', async () => {
    const response: GlassBoxResponse = {
      grievance_id: 'GG-2026-000001',
      status: 'in_review',
      is_sensitive: false,
      identity_hiding_required: false,
      evidence_integrity: [
        {
          evidence_id: 'EVD-1',
          original_filename: 'random.jpg',
          integrity_report: REJECTED_INTEGRITY_REPORT,
        },
      ],
      intake: { executed: false },
      historical_rag: { executed: false, similar_cases_count: 0, precedents: [] },
      policy: {
        executed: true,
        applied_rule_ids: [],
        rule_explanations: [],
        is_sensitive: false,
        requires_human_review: true,
      },
      decision: {},
      action: { escalations: [], actions: [], webhook_deliveries: [] },
      observability: { trace_status: 'Not available', action_ids: [], audit_timeline: [] },
    }
    vi.spyOn(explainabilityService, 'fetchGrievanceExplainability').mockResolvedValue(response)

    render(
      <LanguageProvider>
        <GlassBoxCaseCard grievanceId="GG-2026-000001" />
      </LanguageProvider>,
    )

    expect(await screen.findByText('Evidence integrity review')).toBeInTheDocument()
    expect(screen.getByText('Not a Verified Camera Photo')).toBeInTheDocument()
  })

    function PrecheckHarness() {
      const [photos, setPhotos] = useState<grievanceService.GrievanceAttachment[]>([])
      const [files, setFiles] = useState<File[]>([])
      const [sources, setSources] = useState<grievanceService.EvidenceCaptureSource[]>([])
      const [blocked, setBlocked] = useState(false)
      return (
        <>
          <EvidenceUploadInput
            attachments={photos}
            imageFiles={files}
            captureSources={sources}
            video={null}
            language="English"
            precheckEnabled
            onIntegrityBlockingChange={setBlocked}
            onChange={(next) => {
              setPhotos(next.attachments)
              setFiles(next.imageFiles)
              setSources(next.captureSources)
            }}
          />
          <button type="button" disabled={blocked}>Continue</button>
        </>
      )
    }

  it('blocks identical original bytes across filenames and rechecks the survivor', async () => {
    const user = userEvent.setup()
    vi.spyOn(evidenceMedia, 'processSelectedPhoto').mockImplementation(async file => ({
      id: file.name, filename: file.name, mime_type: 'image/jpeg', size_bytes: 4, data_base64: 'ZmFrZQ==',
    }))
    const check = vi.spyOn(grievanceService, 'precheckEvidencePhoto').mockResolvedValue(VERIFIED_RESPONSE)
    render(<LanguageProvider><PrecheckHarness /></LanguageProvider>)
    const files = ['first.jpg', 'copy.jpg'].map(name => new File(['same'], name, { type: 'image/jpeg' }))
    fireEvent.change(screen.getByLabelText('Photos'), { target: { files } })
    expect(await screen.findByRole('dialog')).toHaveTextContent('This exact image is already attached to this complaint.')
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await user.click(screen.getByLabelText('Close evidence integrity dialog'))
    await user.click(screen.getByLabelText('Remove photo first.jpg'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
    expect(check.mock.calls.map(([file]) => file.name)).toEqual(['first.jpg', 'copy.jpg'])
    fireEvent.change(screen.getByLabelText('Photos'), {
      target: { files: [new File(['different'], 'third.jpg', { type: 'image/jpeg' })] },
    })
    await user.click(await screen.findByLabelText(/Replace.*copy\.jpg/i))
    fireEvent.change(screen.getByLabelText('Replace photo input'), {
      target: { files: [new File(['different'], 'replacement.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByRole('dialog')).toHaveTextContent('This exact image is already attached')
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remove Photo' }))
    expect(screen.getByLabelText('Remove photo third.jpg')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
  })

  it('prechecks the original selected and replacement File objects', async () => {
    const user = userEvent.setup()
    const validAttachment: grievanceService.GrievanceAttachment = {
      id: 'photo-valid',
      filename: 'camera.jpg',
      mime_type: 'image/jpeg',
      data_base64: 'ZmFrZQ==',
      size_bytes: 4,
    }
    const rejectedAttachment: grievanceService.GrievanceAttachment = {
      ...validAttachment,
      id: 'photo-rejected',
      filename: 'random.jpg',
    }
    const replacementAttachment: grievanceService.GrievanceAttachment = {
      ...validAttachment,
      id: 'photo-replacement',
      filename: 'replacement.jpg',
    }
    vi.spyOn(evidenceMedia, 'processSelectedPhoto')
      .mockResolvedValueOnce(validAttachment)
      .mockResolvedValueOnce(rejectedAttachment)
      .mockResolvedValueOnce(replacementAttachment)
    const precheckSpy = vi.spyOn(grievanceService, 'precheckEvidencePhoto')

    let resolveValid!: (result: grievanceService.EvidencePrecheckResponse) => void
    precheckSpy.mockReturnValueOnce(new Promise((resolve) => {
      resolveValid = resolve
    }))

    render(<LanguageProvider><PrecheckHarness /></LanguageProvider>)
    expect(screen.getByText(/taken in the last 5 days/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    await user.click(screen.getByRole('menuitem', { name: 'Photos' }))
    const selectedFile = new File(
      [new Uint8Array(2_500_000)],
      validAttachment.filename,
      { type: 'image/jpeg' },
    )
    fireEvent.change(screen.getByLabelText('Photos'), {
      target: { files: [selectedFile] },
    })
    expect(await screen.findByText('Checking photo integrity...')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await waitFor(() =>
      expect(precheckSpy.mock.calls.some(([file]) => file === selectedFile)).toBe(true),
    )
    expect(precheckSpy).toHaveBeenCalledWith(
      selectedFile,
      expect.any(AbortSignal),
      'gallery_upload',
    )

    resolveValid(VERIFIED_RESPONSE)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
    expect(screen.getByText('Verified Camera Photo')).toBeInTheDocument()
    const captured = screen.getAllByText(/Captured:/)[0]
    expect(captured.parentElement).toHaveClass('text-[13px]', 'tabular-nums', 'text-[var(--color-ink)]')
    expect(captured.parentElement).toHaveTextContent('Uploaded:')
    expect(screen.getAllByText(/Uploaded:/).length).toBeGreaterThanOrEqual(1)

    precheckSpy.mockResolvedValueOnce(REJECTED_RESPONSE)
    const rejectedFile = new File(['rejected-camera-bytes'], 'random.jpg', { type: 'image/jpeg' })
    await user.click(screen.getByRole('button', { name: 'Add Photo' }))
    await user.click(screen.getByRole('menuitem', { name: 'Photos' }))
    fireEvent.change(screen.getByLabelText('Photos'), {
      target: { files: [rejectedFile] },
    })

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'Not a Verified Camera Photo' })).toBeInTheDocument()
    expect(screen.getByText('This image could not be verified as a fresh camera photo.')).toBeInTheDocument()
    expect(dialog.textContent?.toLowerCase()).not.toMatch(/whatsapp|screenshot|downloaded/)
    expect(screen.getByRole('button', { name: 'Replace Photo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Photo' })).toBeInTheDocument()
    await waitFor(() =>
      expect(precheckSpy.mock.calls.some(([file]) => file === rejectedFile)).toBe(true),
    )
    expect(precheckSpy).toHaveBeenCalledWith(
      rejectedFile,
      expect.any(AbortSignal),
      'gallery_upload',
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled())

    precheckSpy.mockResolvedValueOnce(VERIFIED_RESPONSE)
    await user.click(screen.getByRole('button', { name: 'Replace Photo' }))
    const replacementFile = new File(['replacement-camera-bytes'], 'replacement.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Replace photo input'), {
      target: { files: [replacementFile] },
    })
    await waitFor(() =>
      expect(precheckSpy.mock.calls.some(([file]) => file === replacementFile)).toBe(true),
    )
    expect(precheckSpy).toHaveBeenCalledWith(
      replacementFile,
      expect.any(AbortSignal),
      'gallery_upload',
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
  })
})
