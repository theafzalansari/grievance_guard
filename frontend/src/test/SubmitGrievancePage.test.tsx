import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'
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
        <Route path="/submit-grievance" element={<SubmitGrievancePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SubmitGrievancePage (Citizen Intake Workspace)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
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

    // Switch language to Marathi & Hindi
    await user.click(screen.getByRole('radio', { name: /मराठी/i }))
    expect(screen.getByRole('heading', { name: 'तक्रार नोंदवा' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /हिन्दी/i }))
    expect(screen.getByRole('heading', { name: 'शिकायत दर्ज करें' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /English/i }))

    // Empty Step 1 validation
    await user.click(screen.getByRole('button', { name: /Continue/i }))
    expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument()
  })

  it('resolves subcategories and department, validates location, preserves state on Back, and submits', async () => {
    const user = userEvent.setup()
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

    renderCitizenIntake()

    // Step 1
    await user.click(screen.getByRole('radio', { name: /मराठी/i }))
    await user.type(screen.getByPlaceholderText(/प्रभाग ४/i), 'Water pipeline leakage near Ward 4')
    await user.type(
      screen.getByPlaceholderText(/समस्येचे स्वरूप/i),
      'Main pipeline has been leaking continuously for two days.',
    )
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    // Step 2: verify categories loaded and location validation works
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /तक्रार श्रेणी/i })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    expect(screen.getByText(/Please select a complaint category/i)).toBeInTheDocument()
    expect(screen.getByText(/Please enter your district/i)).toBeInTheDocument()

    // Select Category & Subcategory
    await user.selectOptions(screen.getByRole('combobox', { name: /तक्रार श्रेणी/i }), 'Water Supply')
    await user.selectOptions(screen.getByRole('combobox', { name: /उपश्रेणी/i }), 'C003')

    // Responsible department resolved automatically
    expect(screen.getByText('Water Supply Department')).toBeInTheDocument()

    // Fill location
    const nandedInputs = screen.getAllByPlaceholderText('e.g. Nanded')
    await user.type(nandedInputs[0], 'Nanded')
    await user.type(nandedInputs[1], 'Nanded')
    await user.type(screen.getByPlaceholderText('e.g. Vazirabad'), 'Vazirabad')

    // Back navigation preserves Step 1 state
    await user.click(screen.getByRole('button', { name: /^Back$/i }))
    expect(screen.getByDisplayValue('Water pipeline leakage near Ward 4')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    // Proceed to Step 3 Review
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))
    expect(screen.getByRole('heading', { name: 'Review Your Submission' })).toBeInTheDocument()
    expect(screen.getByText('Water Supply — Pipeline leakage')).toBeInTheDocument()

    // Confirm and submit
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /Submit Grievance/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Grievance Submitted' })).toBeInTheDocument()
    })
    expect(screen.getByText('GG-2026-000042')).toBeInTheDocument()
    expect(createSpy).toHaveBeenCalledTimes(1)
  })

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

    await user.type(screen.getByPlaceholderText(/Water pipeline leakage/i), 'Streetlight outage')
    await user.type(
      screen.getByPlaceholderText(/Describe the issue/i),
      'Main street light has not worked for one week.',
    )
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /^Category/i })).toBeInTheDocument()
    })
    await user.selectOptions(
      screen.getByRole('combobox', { name: /^Category/i }),
      'Roads and Infrastructure',
    )
    const nandedInputs = screen.getAllByPlaceholderText('e.g. Nanded')
    await user.type(nandedInputs[0], 'Nanded')
    await user.type(nandedInputs[1], 'Nanded')
    await user.type(screen.getByPlaceholderText('e.g. Vazirabad'), 'Main Road')
    await user.click(screen.getByRole('button', { name: /Review Complaint/i }))

    await user.click(screen.getByRole('checkbox'))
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
  })
})
