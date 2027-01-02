import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CitizenResolutionPanel } from '../components/CitizenResolutionPanel'
import { EvidenceUploadInput } from '../components/EvidenceUploadInput'
import { EvidenceViewerSection } from '../components/EvidenceViewerSection'
import { LanguageProvider } from '../contexts/LanguageContext'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'
import * as aiIntakeService from '../services/aiIntakeService'
import * as evidenceMedia from '../services/evidenceMedia'
import * as grievanceService from '../services/grievanceService'
import * as healthService from '../services/healthService'
import * as referenceService from '../services/referenceService'

const CATEGORIES: referenceService.CategoryReference[] = [
  {
    category_id: 'C001',
    category: 'Roads and Infrastructure',
    subcategory: 'Potholes / damaged roads',
    responsible_department_id: 'D001',
    responsible_department: 'Public Works Department',
    default_assignee: 'PWD Officer',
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
    service_scope: 'Road repair',
    jurisdiction_type: 'District-wide',
    jurisdiction_mapping: 'All talukas',
    notes: null,
  },
]

describe('Hybrid Evidence Storage & Video Upload Frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    vi.stubGlobal('URL', {
      ...window.URL,
      createObjectURL: vi.fn(() => 'blob:mock-preview-url'),
      revokeObjectURL: vi.fn(),
    })
  })

  it('supports photo/video selection, size & duration validation, progress bar, replace, remove, and retry', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onRetry = vi.fn()

    vi.spyOn(evidenceMedia, 'processSelectedPhoto').mockResolvedValue({
      id: 'att-1',
      filename: 'pothole.jpg',
      mime_type: 'image/jpeg',
      data_base64: 'ZmFrZS1qcGVn',
      size_bytes: 9,
    })

    const probeSpy = vi.spyOn(evidenceMedia.evidenceProbes, 'probeVideoDuration')
    probeSpy.mockResolvedValueOnce(45) // First video exceeds 30s limit

    const { rerender } = render(
      <LanguageProvider>
        <EvidenceUploadInput
          attachments={[]}
          imageFiles={[]}
          video={null}
          language="English"
          onChange={onChange}
        />
      </LanguageProvider>,
    )

    expect(screen.getByRole('button', { name: /Add Photo/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Upload Video/i })).toBeInTheDocument()

    // Invalid >30s video shows clear validation error
    const vidInput = screen.getByLabelText('Choose Video') as HTMLInputElement
    const longVideoFile = new File([new Uint8Array(1024)], 'too_long.mp4', { type: 'video/mp4' })
    fireEvent.change(vidInput, { target: { files: [longVideoFile] } })
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/30 seconds or shorter/i)
    })

    // Oversized >20 MB video shows clear validation error
    const hugeVideoFile = new File([new Uint8Array(1024)], 'huge.mp4', { type: 'video/mp4' })
    Object.defineProperty(hugeVideoFile, 'size', { value: 21 * 1024 * 1024 })
    fireEvent.change(vidInput, { target: { files: [hugeVideoFile] } })
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/20 MB or smaller/i)
    })

    // Valid <=30s video succeeds
    probeSpy.mockResolvedValueOnce(14.5)
    const validVideoFile = new File([new Uint8Array(2048)], 'valid_clip.mp4', { type: 'video/mp4' })
    fireEvent.change(vidInput, { target: { files: [validVideoFile] } })
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({
            filename: 'valid_clip.mp4',
            duration_seconds: 14.5,
          }),
        }),
      )
    })

    const selectedVideo: evidenceMedia.SelectedVideoEvidence = {
      id: 'vid-1',
      filename: 'valid_clip.mp4',
      mime_type: 'video/mp4',
      size_bytes: 2048,
      duration_seconds: 14.5,
      previewUrl: 'blob:mock-preview-url',
      file: validVideoFile,
    }

    rerender(
      <LanguageProvider>
        <EvidenceUploadInput
          attachments={[]}
          imageFiles={[]}
          video={selectedVideo}
          language="English"
          uploadProgress={42}
          uploadError="Upload interrupted"
          onRetryUpload={onRetry}
          onChange={onChange}
        />
      </LanguageProvider>,
    )

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42')
    await user.click(screen.getByRole('button', { name: /Retry Upload/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('valid_clip.mp4')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Remove valid_clip\.mp4/i }))
    expect(onChange).toHaveBeenLastCalledWith({
      attachments: [],
      captureSources: [],
      imageFiles: [],
      video: null,
    })
  })

  it('submits multipart grievance with video via createGrievanceWithEvidence', async () => {
    const user = userEvent.setup()
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValue({
      items: CATEGORIES,
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(referenceService, 'fetchDepartments').mockResolvedValue({
      items: DEPARTMENTS,
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(healthService, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'GrievanceGuard API',
      version: '0.1.0',
      environment: 'test',
      timestamp: '2026-12-29T00:00:00Z',
      database: { connected: true, status: 'connected', database: 'grievance_guard' },
      evidence_storage_enabled: true,
    })
    vi.spyOn(evidenceMedia.evidenceProbes, 'probeVideoDuration').mockResolvedValue(10)
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockRejectedValue(new Error('skip'))
    const submitMultipartSpy = vi
      .spyOn(grievanceService, 'createGrievanceWithEvidence')
      .mockRejectedValueOnce(new Error('Upload timed out'))
      .mockResolvedValue({
        grievance_id: 'GG-2026-000999',
        title: 'Waterlogged pothole road',
        description: 'Large road pothole flooding with rainwater near school.',
        language: 'English',
        category: 'Roads and Infrastructure',
        subcategory: 'Potholes / damaged roads',
        location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
        urgency: 'medium',
        severity: 'medium',
        affected_population: null,
        assigned_department: 'Public Works Department',
        status: 'submitted',
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: true,
        complaint_evidence: [
          {
            evidence_id: 'EVD-1',
            storage_path: 'complaints/GG-2026-000999/clip.mp4',
            storage_backend: 'supabase',
            original_filename: 'clip.mp4',
            mime_type: 'video/mp4',
            size_bytes: 2048,
            evidence_type: 'video',
            duration_seconds: 10,
            uploaded_at: '2026-12-29T00:00:00Z',
          },
        ],
        created_at: '2026-12-29T00:00:00Z',
        updated_at: '2026-12-29T00:00:00Z',
      })

    render(
      <MemoryRouter>
        <SubmitGrievancePage />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText(/Water pipeline leakage/i), {
      target: { value: 'Waterlogged pothole road' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Describe the issue/i), {
      target: { value: 'Large road pothole flooding with rainwater near school.' },
    })

    const vidInput = screen.getByLabelText('Choose Video') as HTMLInputElement
    const clip = new File([new Uint8Array(2048)], 'clip.mp4', { type: 'video/mp4' })
    fireEvent.change(vidInput, { target: { files: [clip] } })
    await waitFor(() => {
      expect(screen.getByLabelText('clip.mp4')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /^Category \*/i })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('combobox', { name: /^Category \*/i }))
    await user.click(screen.getByRole('option', { name: 'Roads and Infrastructure' }))
    const inputs = screen.getAllByPlaceholderText(/e\.g\. Nanded/i)
    await user.type(inputs[0], 'Pune')
    await user.type(inputs[1], 'Haveli')
    await user.type(screen.getByPlaceholderText(/Vazirabad/i), 'Kothrud')

    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))

    expect(await screen.findByText('Upload timed out')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))
    const [first, retry] = submitMultipartSpy.mock.calls
    expect(first[2].idempotencyKey).toBeTruthy()
    expect(retry[2].idempotencyKey).toBe(first[2].idempotencyKey)
    expect(retry[1].video).toBe(clip)
    expect(retry[0]).toEqual(first[0])
    await waitFor(() => {
      expect(submitMultipartSpy).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Waterlogged pothole road' }),
        expect.objectContaining({ video: clip }),
        expect.any(Object),
      )
      expect(screen.getByText('GG-2026-000999')).toBeInTheDocument()
    })
  })

  it('renders authorized signed evidence thumbnails and video player in CitizenResolutionPanel', async () => {
    const fetchUrlsSpy = vi
      .spyOn(grievanceService, 'fetchGrievanceEvidenceUrls')
      .mockResolvedValue({
        grievance_id: 'GG-2026-000999',
        generated_at: '2026-12-29T00:05:00Z',
        items: [
          {
            evidence_id: 'EVD-IMG-1',
            source: 'complaint',
            evidence_type: 'image',
            mime_type: 'image/jpeg',
            original_filename: 'before_cloud.jpg',
            size_bytes: 50000,
            signed_url: 'https://mock.supabase.co/storage/v1/object/sign/before_cloud.jpg?token=t1',
            expires_in_seconds: 300,
          },
          {
            evidence_id: 'EVD-VID-1',
            source: 'resolution',
            evidence_type: 'video',
            mime_type: 'video/mp4',
            original_filename: 'after_repair.mp4',
            size_bytes: 1200000,
            duration_seconds: 9.2,
            signed_url: 'https://mock.supabase.co/storage/v1/object/sign/after_repair.mp4?token=t2',
            expires_in_seconds: 300,
          },
        ],
      })

    const grievance: grievanceService.Grievance = {
      grievance_id: 'GG-2026-000999',
      title: 'Waterlogged pothole road',
      description: 'Road repaired.',
      language: 'English',
      category: 'Roads and Infrastructure',
      location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
      urgency: 'medium',
      severity: 'medium',
      affected_population: null,
      assigned_department: 'Public Works Department',
      status: 'pending_citizen_confirmation',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: true,
      complaint_evidence: [
        {
          evidence_id: 'EVD-IMG-1',
          storage_path: 'complaints/GG-2026-000999/a.jpg',
          storage_backend: 'supabase',
          original_filename: 'before_cloud.jpg',
          mime_type: 'image/jpeg',
          size_bytes: 50000,
          evidence_type: 'image',
          uploaded_at: '2026-12-29T00:00:00Z',
        },
      ],
      resolution_evidence: [
        {
          evidence_id: 'EVD-VID-1',
          storage_path: 'resolutions/GG-2026-000999/1/b.mp4',
          storage_backend: 'supabase',
          original_filename: 'after_repair.mp4',
          mime_type: 'video/mp4',
          size_bytes: 1200000,
          evidence_type: 'video',
          duration_seconds: 9.2,
          uploaded_at: '2026-12-29T00:04:00Z',
        },
      ],
      created_at: '2026-12-29T00:00:00Z',
      updated_at: '2026-12-29T00:04:00Z',
    }

    render(
      <LanguageProvider>
        <CitizenResolutionPanel grievance={grievance} onUpdated={vi.fn()} />
        <EvidenceViewerSection
          grievanceId="GG-2026-000999"
          scope="grievances"
          complaintEvidence={grievance.complaint_evidence}
        />
      </LanguageProvider>,
    )

    await waitFor(() => {
      expect(fetchUrlsSpy).toHaveBeenCalledWith('GG-2026-000999', 'citizen', expect.any(AbortSignal))
      expect(screen.getAllByAltText('before_cloud.jpg')[0]).toHaveAttribute(
        'src',
        expect.stringContaining('token=t1'),
      )
      expect(screen.getAllByLabelText('after_repair.mp4')[0]).toHaveAttribute(
        'src',
        expect.stringContaining('token=t2'),
      )
    })
  })
})
