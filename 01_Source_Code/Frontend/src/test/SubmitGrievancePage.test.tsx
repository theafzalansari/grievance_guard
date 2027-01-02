vi.mock('../services/healthService', () => ({ fetchHealthStatus: async () => ({ evidence_storage_enabled: false }) }))
import { selectThemedOption } from './themedSelectHelpers'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'
import * as aiIntakeService from '../services/aiIntakeService'
import * as imageAttachmentService from '../services/imageAttachment'
import * as grievanceService from '../services/grievanceService'
import * as referenceService from '../services/referenceService'

const MOCK_CATEGORIES: referenceService.CategoryReference[] = [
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
    category_id: 'C004',
    category: 'Water Supply',
    subcategory: 'Irregular water supply',
    responsible_department_id: 'D002',
    responsible_department: 'Water Supply Department',
    default_assignee: 'Water Duty Officer',
    sla_days: 5,
    sensitive: false,
    identity_hiding: false,
    default_priority: 'MEDIUM',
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

const MOCK_DEPARTMENTS: referenceService.DepartmentDirectoryItem[] = [
  {
    department_id: 'D001',
    department_name: 'Public Works Department',
    service_scope: 'Road maintenance and street infrastructure',
    jurisdiction_type: 'District-wide',
    jurisdiction_mapping: 'All talukas',
    notes: null,
  },
  {
    department_id: 'D002',
    department_name: 'Water Supply Department',
    service_scope: 'Water supply, pipeline leakage, water quality',
    jurisdiction_type: 'District-wide',
    jurisdiction_mapping: 'All talukas',
    notes: null,
  },
]

function renderCitizenIntake() {
  return render(
    <MemoryRouter initialEntries={['/submit-grievance']}>
      <Routes>
        <Route path="/" element={<div>Landing Home</div>} />
        <Route path="/submit-grievance" element={<LanguageProvider><SubmitGrievancePage /></LanguageProvider>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SubmitGrievancePage (Citizen Intake Workspace)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    vi.spyOn(grievanceService, 'precheckEvidencePhoto').mockResolvedValue({
      status: 'verified_camera',
      is_real_camera: true,
      captured_at: '2026-12-30T10:00:00Z',
      uploaded_at: '2026-12-30T11:00:00Z',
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
    })
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValue({
      items: MOCK_CATEGORIES,
      total: MOCK_CATEGORIES.length,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(referenceService, 'fetchDepartments').mockResolvedValue({
      items: MOCK_DEPARTMENTS,
      total: MOCK_DEPARTMENTS.length,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
  })

  it('renders citizen route, loads reference data, switches languages, and validates Step 1', async () => {
    const user = userEvent.setup()
    renderCitizenIntake()

    expect(screen.getByRole('heading', { name: 'Submit a Citizen Grievance' })).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText(
        'e.g. There has been no water supply in our area for the last four days...',
      ),
    ).toBeInTheDocument()

    // Switch language to Marathi & Hindi
    await user.click(screen.getByRole('radio', { name: /मराठी/i }))
    expect(screen.getByRole('heading', { name: 'तक्रार नोंदवा' })).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText('उदा. आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही...'),
    ).toBeInTheDocument()

    expect(screen.getByText('तुमची समस्या तुमच्या शब्दांत सांगा')).toBeInTheDocument()
    expect(screen.getByText('श्रेणी आणि ठिकाण')).toBeInTheDocument()
    const globalLanguage = screen.getAllByRole('combobox', { name: 'Website language' })[0]
    expect(globalLanguage).toHaveTextContent('मराठी')
    await selectThemedOption(user, globalLanguage, 'hi')
    expect(screen.getByRole('radio', { name: /हिन्दी/i })).toBeChecked()
    expect(screen.getByText('अपनी समस्या अपने शब्दों में बताएं')).toBeInTheDocument()
    expect(screen.getByText('समीक्षा और पुष्टि')).toBeInTheDocument()
    expect(screen.queryByText('Describe Your Issue Naturally')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'शिकायत दर्ज करें' })).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText('उदा. हमारे इलाके में पिछले चार दिनों से पानी नहीं आ रहा है...'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /English/i }))
    expect(
      screen.getByPlaceholderText(
        'e.g. There has been no water supply in our area for the last four days...',
      ),
    ).toBeInTheDocument()

    // Empty Step 1 validation
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument()
  })

  it('resolves subcategories and department, validates location, preserves state on Back, and submits', async () => {
    const user = userEvent.setup()
    const attachment: imageAttachmentService.GrievanceAttachment = {
      id: 'photo-1',
      filename: 'evidence.png',
      mime_type: 'image/png',
      data_base64: 'aGVsbG8=',
      size_bytes: 5,
    }
    vi.spyOn(imageAttachmentService, 'createImageAttachment').mockResolvedValue(attachment)
    const createSpy = vi.spyOn(grievanceService, 'createGrievance').mockResolvedValue({
      grievance_id: 'GG-2026-000042',
      title: 'Water pipeline leakage near Ward 4',
      description: 'Main pipeline has been leaking continuously for two days.',
      language: 'Marathi',
      category_id: 'C003',
      category: 'Water Supply',
      subcategory: 'Pipeline leakage',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Vazirabad' },
      urgency: 'medium',
      severity: 'medium',
      priority: 'medium',
      affected_population: null,
      status: 'submitted',
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: false,
      submission_date: '2026-12-11T06:00:00Z',
      created_at: '2026-12-11T06:00:00Z',
      updated_at: '2026-12-11T06:00:00Z',
    })

    const page = renderCitizenIntake()

    // Step 1
    await user.click(screen.getByRole('radio', { name: /मराठी/i }))
    await user.type(screen.getByPlaceholderText(/प्रभाग ४/i), 'Water pipeline leakage near Ward 4')
    await user.type(
      screen.getByPlaceholderText(/समस्येचे स्वरूप/i),
      'Main pipeline has been leaking continuously for two days.',
    )
    await user.click(screen.getByRole('button', { name: 'फोटो जोडा' }))
    await user.click(screen.getByRole('menuitem', { name: 'फोटो' }))
    fireEvent.change(screen.getByLabelText('फोटो'), {
      target: { files: [new File(['image'], 'evidence.png', { type: 'image/png' })] },
    })
    expect(await screen.findByRole('img', { name: 'evidence.png' })).toBeInTheDocument()
    await waitFor(() =>
      expect(grievanceService.precheckEvidencePhoto).toHaveBeenCalledWith(
        expect.any(File),
        expect.any(AbortSignal),
        'gallery_upload',
      ),
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /पुढे जा/i })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: /पुढे जा/i }))

    // Step 2: verify categories loaded and location validation works
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /तक्रार श्रेणी/i })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /तक्रार तपासा/i }))
    expect(screen.getByText(/कृपया तक्रारीची श्रेणी निवडा/i)).toBeInTheDocument()
    expect(screen.getByText(/कृपया तुमचा जिल्हा भरा/i)).toBeInTheDocument()

    // Select Category & Subcategory
    await selectThemedOption(user, screen.getByRole('combobox', { name: /तक्रार श्रेणी/i }), 'Water Supply')
    await selectThemedOption(user, screen.getByRole('combobox', { name: /उपश्रेणी/i }), 'C003')

    // Responsible department resolved automatically
    expect(screen.getByText('Water Supply Department')).toBeInTheDocument()

    // Fill location
    const nandedInputs = screen.getAllByPlaceholderText('उदा. नांदेड')
    await user.type(nandedInputs[0], 'Nanded')
    await user.type(nandedInputs[1], 'Nanded')
    await user.type(screen.getByPlaceholderText('उदा. वजिराबाद'), 'Vazirabad')

    // Back navigation preserves Step 1 state
    await user.click(screen.getByRole('button', { name: /^मागे जा$/i }))
    expect(screen.getByDisplayValue('Water pipeline leakage near Ward 4')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /पुढे जा/i }))

    // Proceed to Step 3 Review
    await user.click(screen.getByRole('button', { name: /तक्रार तपासा/i }))
    expect(screen.getByRole('heading', { name: 'तुमची तक्रार तपासा' })).toBeInTheDocument()
    expect(screen.getByText('Water Supply — Pipeline leakage')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'evidence.png' })).toBeInTheDocument()

    const privacy = screen.getByRole('switch')
    expect(privacy).not.toBeChecked()
    await user.click(privacy)
    expect(privacy).toBeChecked()
    // Confirm and submit
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /तक्रार नोंदवा/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'तक्रार नोंदवली' })).toBeInTheDocument()
    })
    expect(screen.getByText('GG-2026-000042')).toBeInTheDocument()
    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        identity_protected: true,
        attachments: [
          expect.objectContaining({
            ...attachment,
            data_base64: 'aW1hZ2U=',
            size_bytes: 5,
          }),
        ],
      }),
      expect.any(String),
    )
    page.unmount()
    renderCitizenIntake()
    expect(screen.getByText('GG-2026-000042')).toBeInTheDocument()
    expect(screen.queryByText('Water pipeline leakage near Ward 4')).not.toBeInTheDocument()
    expect(screen.getByText('D002')).toBeInTheDocument()
    expect(screen.getByText(new Date('2026-12-11T06:00:00Z').toLocaleString())).toBeInTheDocument()
    expect(screen.getByText('Water Supply Department')).toBeInTheDocument()
    expect(createSpy).toHaveBeenCalledTimes(1)
  }, 30_000)

  it('prevents duplicate submissions and preserves form state on backend/network error', async () => {
    const user = userEvent.setup()
    let rejectPromise!: (err: Error) => void
    const pendingPromise = new Promise<grievanceService.Grievance>((_resolve, reject) => {
      rejectPromise = reject
    })
    const createSpy = vi
      .spyOn(grievanceService, 'createGrievance')
      .mockReturnValueOnce(pendingPromise)

    renderCitizenIntake()

    async function confirmDraft() {
      fireEvent.change(screen.getByPlaceholderText(/Water pipeline leakage/i), { target: { value: 'Streetlight outage' } })
      fireEvent.change(screen.getByPlaceholderText(/Describe the issue/i), { target: { value: 'Main street light has not worked for one week.' } })
      await user.click(screen.getByRole('button', { name: /Continue/i }))

      await waitFor(() => {
        expect(screen.getByRole('combobox', { name: /^Category/i })).toBeInTheDocument()
      })
      await selectThemedOption(user,
        screen.getByRole('combobox', { name: /^Category/i }),
        'Roads and Infrastructure',
      )
      const nandedInputs = screen.getAllByPlaceholderText('e.g. Nanded')
      fireEvent.change(nandedInputs[0], { target: { value: 'Nanded' } })
      fireEvent.change(nandedInputs[1], { target: { value: 'Nanded' } })
      fireEvent.change(screen.getByPlaceholderText('e.g. Vazirabad'), { target: { value: 'Main Road' } })
      await user.click(screen.getByRole('button', { name: /Review Complaint/i }))

      await user.click(screen.getByRole('checkbox'))
    }
    await confirmDraft()
    const submitBtn = screen.getByRole('button', { name: /Submit Grievance/i })

    await user.click(submitBtn)
    await user.click(submitBtn) // Duplicate click while in flight
    expect(createSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Submitting/i })).toBeDisabled()

    // Simulate network/server failure
    rejectPromise(new Error('Service temporarily unavailable'))
    await waitFor(() => {
      expect(screen.getByText('Service temporarily unavailable')).toBeInTheDocument()
    })
    // Form state is preserved on Review screen
    expect(screen.getByText('Streetlight outage')).toBeInTheDocument()
    const [original, key] = createSpy.mock.calls[0]
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    createSpy.mockResolvedValue({
      ...original, grievance_id: 'GG-2026-000123', status: 'submitted',
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    } as grievanceService.Grievance)
    await user.click(submitBtn)
    expect(createSpy).toHaveBeenNthCalledWith(2, original, key)
    await user.click(await screen.findByRole('button', { name: /Submit Another Grievance/i }))
    await confirmDraft()
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))
    expect(createSpy.mock.calls[2][0]).toEqual(original)
    expect(createSpy.mock.calls[2][1]).not.toBe(key)
  })

  it('supports AI-assisted extraction, clarification questions, low-confidence display, and manual fallback', async () => {
    const user = userEvent.setup()
    let resolveAI!: (val: aiIntakeService.IntakeAnalyzeResponse) => void
    const aiPromise = new Promise<aiIntakeService.IntakeAnalyzeResponse>((resolve) => {
      resolveAI = resolve
    })
    const analyzeSpy = vi
      .spyOn(aiIntakeService, 'analyzeComplaintWithAI')
      .mockReturnValueOnce(aiPromise)

    renderCitizenIntake()

    fireEvent.change(screen.getByLabelText(/your complaint in your own words/i), {
      target: { value: 'आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))

    // Loading state
    expect(screen.getByRole('button', { name: /Understanding complaint/i })).toBeDisabled()
    expect(analyzeSpy).toHaveBeenCalledTimes(1)

    // Resolve with low-confidence Marathi extraction + clarification question
    resolveAI({
      success: true,
      original_text: 'आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही.',
      detected_language: 'Marathi',
      summary: 'चार दिवसांपासून पाणीपुरवठा खंडित आहे.',
      extracted_fields: {
        title: 'चार दिवसांपासून पाणीपुरवठा खंडित',
        description: 'आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही.',
        category_id: 'C004',
        category: 'Water Supply',
        subcategory: 'Irregular water supply',
        department_id: 'D002',
        assigned_department: 'Water Supply Department',
        location: { district: null, taluka: null, village_or_city: null },
      },
      relevant_entities: ['पाणीपुरवठा'],
      missing_information: ['district', 'taluka', 'village_or_city'],
      clarification_questions: ['Which locality is affected?'],
      confidence: 'low',
      explanation: 'Matched Water Supply; location not stated.',
      requires_human_review: true,
      is_sensitive_category: false,
      identity_hiding_required: false,
    })

    await waitFor(() => {
      expect(screen.getByText(/AI Suggestion · Please Review/i)).toBeInTheDocument()
    })
    expect(screen.getByText(/Confidence: low/i)).toBeInTheDocument()
    expect(screen.getByText(/Low-confidence classification/i)).toBeInTheDocument()
    expect(screen.getByDisplayValue('चार दिवसांपासून पाणीपुरवठा खंडित')).toBeInTheDocument()

    // Answer clarification question
    await user.type(screen.getByPlaceholderText('Optional answer'), 'Vazirabad')

    // Reject AI suggestions -> clears title & preserves original statement
    await user.click(screen.getByRole('button', { name: /Reject AI Suggestions/i }))
    expect(screen.queryByText(/AI Suggestion · Please Review/i)).not.toBeInTheDocument()
  })

  it('falls back gracefully to manual entry when Gemini fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockRejectedValueOnce(
      new Error('AI service is temporarily unavailable. Please continue manually.'),
    )

    renderCitizenIntake()

    const complaintText = 'There has been no water supply in our area for four days.'
    fireEvent.change(screen.getByLabelText(/your complaint in your own words/i), {
      target: { value: complaintText },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))

    await waitFor(() => {
      expect(
        screen.getByText(/AI service is temporarily unavailable/i),
      ).toBeInTheDocument()
    })
    // Original text is preserved in both natural and manual description boxes
    expect(screen.getAllByDisplayValue(complaintText)).toHaveLength(2)
  })

  it('displays sensitive and identity-hiding policy guidance on the review step without internal rule codes', async () => {
    const user = userEvent.setup()
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValueOnce({
      items: [
        ...MOCK_CATEGORIES,
        {
          category_id: 'C018',
          category: 'Women and Child Welfare',
          subcategory: 'Child safety / protection concern',
          responsible_department_id: 'D002',
          responsible_department: 'Water Supply Department',
          default_assignee: 'Protection Officer',
          sla_days: 1,
          sensitive: true,
          identity_hiding: true,
          default_priority: 'CRITICAL',
          auto_resolution_allowed: false,
          policy_note: 'Mandatory officer review.',
        },
      ],
      total: 4,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })

    vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI').mockResolvedValueOnce({
      success: true,
      original_text: 'Confidential child protection concern reported in Vazirabad.',
      detected_language: 'English',
      summary: 'Confidential child protection review requested.',
      extracted_fields: {
        title: 'Confidential child protection review',
        description: 'Confidential child protection concern reported in Vazirabad.',
        category_id: 'C018',
        category: 'Women and Child Welfare',
        subcategory: 'Child safety / protection concern',
        department_id: 'D002',
        assigned_department: 'Water Supply Department',
        location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Vazirabad' },
      },
      relevant_entities: [],
      missing_information: [],
      clarification_questions: [],
      confidence: 'high',
      explanation: 'Matched sensitive category.',
      requires_human_review: true,
      is_sensitive_category: true,
      identity_hiding_required: true,
      policy_evaluation: {
        policy_status: 'requires_review',
        requires_human_review: true,
        is_sensitive: true,
        identity_hiding_required: true,
        auto_resolution_allowed: false,
        policy_reasons: [
          'This grievance involves a sensitive category and must be reviewed by an authorized officer.',
          'Identity protection applies to this category; personal details are restricted from public records.',
        ],
        applied_rules: ['RULE_1_SENSITIVE_GRIEVANCE', 'RULE_2_IDENTITY_PROTECTION'],
        review_priority: 'critical',
        category_id: 'C018',
      },
    })

    renderCitizenIntake()

    fireEvent.change(screen.getByLabelText(/your complaint in your own words/i), {
      target: { value: 'Confidential child protection concern reported in Vazirabad.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))

    await waitFor(() => {
      expect(screen.getByText(/AI Suggestion · Please Review/i)).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))

    const policyPanel = screen.getByLabelText('Policy and review guidance')
    expect(policyPanel).toHaveTextContent('Officer Review Required')
    expect(policyPanel).toHaveTextContent(/Sensitive grievance notice/i)
    expect(policyPanel).toHaveTextContent(/Privacy protection/i)
    // Internal rule codes must not be exposed to citizens
    expect(policyPanel).not.toHaveTextContent('RULE_1_SENSITIVE_GRIEVANCE')
  })

  it('forwards analysis_token on submit when category is unchanged and invalidates stale policy when category changes', async () => {
    const user = userEvent.setup()

    const analyzeMock = vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI')
    analyzeMock.mockResolvedValueOnce({
      success: true,
      original_text: 'Water pipeline leaking near Ward 4 in Nanded.',
      relevance_status: 'relevant',
      detected_language: 'English',
      summary: 'Water pipeline leak near Ward 4.',
      extracted_fields: {
        title: 'Water pipeline leak near Ward 4',
        description: 'Water pipeline leaking near Ward 4 in Nanded.',
        category_id: 'C003',
        category: 'Water Supply',
        subcategory: 'Pipeline leakage',
        department_id: 'D002',
        assigned_department: 'Water Supply Department',
        location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Ward 4' },
      },
      relevant_entities: [],
      missing_information: [],
      requires_clarification: false,
      clarification_questions: [],
      confidence: 'high',
      explanation: 'Matched Water Supply.',
      requires_human_review: false,
      is_sensitive_category: false,
      identity_hiding_required: false,
      routing_decision: 'standard_department_routing',
      recommended_status: 'triaged',
      analysis_token: 'signed.token.c003',
      policy_evaluation: {
        policy_status: 'permitted_for_routing',
        requires_human_review: false,
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: true,
        policy_reasons: ['Standard routing criteria met.'],
        applied_rules: [],
        review_priority: 'standard',
        category_id: 'C003',
      },
    })

    const createSpy = vi.spyOn(grievanceService, 'createGrievance').mockResolvedValue({
      grievance_id: 'GG-2026-000099',
      title: 'Water pipeline leak near Ward 4',
      description: 'Water pipeline leaking near Ward 4 in Nanded.',
      language: 'English',
      category_id: 'C003',
      category: 'Water Supply',
      subcategory: 'Pipeline leakage',
      department_id: 'D002',
      assigned_department: 'Water Supply Department',
      location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Ward 4' },
      urgency: 'medium',
      severity: 'medium',
      priority: 'medium',
      affected_population: null,
      status: 'triaged',
      requires_human_review: false,
      is_sensitive: false,
      identity_hiding_required: false,
      auto_resolution_allowed: true,
      submission_date: '2026-12-16T00:00:00Z',
      created_at: '2026-12-16T00:00:00Z',
      updated_at: '2026-12-16T00:00:00Z',
    })

    // Case 1: Keep AI category C003 -> analysis_token is sent
    const { unmount } = renderCitizenIntake()
    fireEvent.change(screen.getByLabelText(/your complaint in your own words/i), {
      target: { value: 'Water pipeline leaking near Ward 4 in Nanded.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await waitFor(() => {
      expect(screen.getByText(/AI Suggestion · Please Review/i)).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /^Category/i })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Grievance Submitted' })).toBeInTheDocument()
    })
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        category_id: 'C003',
        analysis_token: 'signed.token.c003',
      }),
      expect.any(String),
    )
    await user.click(screen.getByRole('button', { name: 'Submit Another Grievance' }))
    unmount()

    // Case 2: Change category after analysis -> stale analysis_token is invalidated and omitted
    createSpy.mockClear()
    analyzeMock.mockResolvedValueOnce({
      success: true,
      original_text: 'Water pipeline leaking near Ward 4 in Nanded.',
      relevance_status: 'relevant',
      detected_language: 'English',
      summary: 'Water pipeline leak near Ward 4.',
      extracted_fields: {
        title: 'Water pipeline leak near Ward 4',
        description: 'Water pipeline leaking near Ward 4 in Nanded.',
        category_id: 'C003',
        category: 'Water Supply',
        subcategory: 'Pipeline leakage',
        department_id: 'D002',
        assigned_department: 'Water Supply Department',
        location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'Ward 4' },
      },
      relevant_entities: [],
      missing_information: [],
      requires_clarification: false,
      clarification_questions: [],
      confidence: 'high',
      explanation: 'Matched Water Supply.',
      requires_human_review: false,
      is_sensitive_category: false,
      identity_hiding_required: false,
      routing_decision: 'standard_department_routing',
      recommended_status: 'triaged',
      analysis_token: 'signed.token.c003',
      policy_evaluation: {
        policy_status: 'permitted_for_routing',
        requires_human_review: false,
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: true,
        policy_reasons: ['Stale C003 reason that must not appear'],
        applied_rules: [],
        review_priority: 'standard',
        category_id: 'C003',
      },
    })

    renderCitizenIntake()
    fireEvent.change(screen.getByLabelText(/your complaint in your own words/i), {
      target: { value: 'Water pipeline leaking near Ward 4 in Nanded.' },
    })
    await user.click(screen.getByRole('button', { name: /Understand my complaint/i }))
    await waitFor(() => {
      expect(screen.getByText(/AI Suggestion · Please Review/i)).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /^Category/i })).toBeInTheDocument()
    })
    await selectThemedOption(user,
      screen.getByRole('combobox', { name: /^Category/i }),
      'Roads and Infrastructure',
    )
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    expect(screen.queryByText(/Stale C003 reason/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Grievance Submitted' })).toBeInTheDocument()
    })
    const submittedPayload = createSpy.mock.calls[0][0]
    expect(submittedPayload.category_id).toBe('C001')
    expect(submittedPayload.analysis_token).toBeUndefined()
  }, 30_000)
})
