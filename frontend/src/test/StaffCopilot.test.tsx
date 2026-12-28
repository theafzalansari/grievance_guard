import { selectThemedOptionByClick } from './themedSelectHelpers'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StaffCopilot } from '../components/StaffCopilot'
import { LanguageProvider } from '../contexts/LanguageContext'
import * as authContext from '../contexts/AuthContext'
import * as copilotService from '../services/copilotService'

vi.mock('../services/copilotService')

const makeAuthValue = (role: 'officer' | 'department_user' | 'admin' | 'citizen') => ({
  user: {
    user_id: `USR-${role}`,
    email: `${role}@example.gov.in`,
    full_name: `Test ${role}`,
    role,
    department_id: role === 'department_user' ? 'D002' : null,
    department_name: role === 'department_user' ? 'Water Supply Department' : null,
    is_active: true,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  status: 'authenticated' as const,
  isAuthenticated: true,
  loading: false,
  sessionExpired: false,
  login: vi.fn(),
  register: vi.fn(),
  verifyRegistrationOtp: vi.fn(),
  logout: vi.fn(),
  refreshSession: vi.fn(),
  refreshUser: vi.fn(),
})

describe('AI Staff Copilot', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('shows launcher for admin and hides launcher for citizen role', () => {
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue(makeAuthValue('admin'))
    render(
      <MemoryRouter>
        <LanguageProvider>
          <StaffCopilot />
        </LanguageProvider>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('staff-copilot-launcher')).toBeTruthy()
    expect(screen.getByTestId('staff-copilot-bubble')).toBeTruthy()
    cleanup()

    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue(makeAuthValue('citizen'))
    render(
      <MemoryRouter>
        <LanguageProvider>
          <StaffCopilot />
        </LanguageProvider>
      </MemoryRouter>,
    )
    expect(screen.queryByTestId('staff-copilot-launcher')).toBeNull()
    cleanup()
  })

  it('renders officer suggestions, active grievance context, chat response, and retry on error', async () => {
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue(makeAuthValue('officer'))
    vi.mocked(copilotService.fetchCopilotSuggestions).mockResolvedValue({
      role: 'officer',
      suggestions: [
        {
          id: 'off-workload',
          label: 'Pending workload',
          prompt: 'Summarize my pending grievances.',
          category: 'workload',
        },
      ],
    })
    vi.mocked(copilotService.sendCopilotMessage)
      .mockRejectedValueOnce(new Error('Groq temporarily unavailable'))
      .mockResolvedValueOnce({
        conversation_id: 'cop_123',
        response: 'GG-2026-000010 is marked critical with BREACHED SLA.',
        detected_language: 'English',
        role: 'officer',
        references: [
          {
            type: 'grievance',
            id: 'GG-2026-000010',
            label: 'GG-2026-000010',
            status: 'in_review',
            route: '/app/grievances?grievance_id=GG-2026-000010',
          },
        ],
        recommendations: ['Assign field inspection today.'],
        draft_response: 'We are inspecting your complaint GG-2026-000010.',
        tool_calls: ['get_my_grievance_details'],
        metadata: { is_ai_advisory: true },
      })

    render(
      <MemoryRouter initialEntries={['/app/grievances?grievance_id=GG-2026-000010']}>
        <LanguageProvider>
          <StaffCopilot />
        </LanguageProvider>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByTestId('staff-copilot-launcher'))
    await waitFor(() => expect(screen.getByTestId('staff-copilot-drawer')).toBeTruthy())
    expect(screen.getByText(/Active Case Context: GG-2026-000010/)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Pending workload')).toBeTruthy())

    // Trigger first call (fails -> shows error + retry)
    fireEvent.click(screen.getByText('Pending workload'))
    await waitFor(() => expect(screen.getByText('Groq temporarily unavailable')).toBeTruthy())

    // Retry succeeds
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(screen.getByText('GG-2026-000010 is marked critical with BREACHED SLA.')).toBeTruthy(),
    )
    expect(screen.getByText('Assign field inspection today.')).toBeTruthy()
    expect(screen.getByText('We are inspecting your complaint GG-2026-000010.')).toBeTruthy()

    // Clear conversation calls delete
    vi.mocked(copilotService.deleteCopilotConversation).mockResolvedValue({
      conversation_id: 'cop_123',
      deleted: true,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() =>
      expect(copilotService.deleteCopilotConversation).toHaveBeenCalledWith('cop_123'),
    )
  })

  it('renders department copilot badge and supports language selection', async () => {
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue(makeAuthValue('department_user'))
    vi.mocked(copilotService.fetchCopilotSuggestions).mockResolvedValue({
      role: 'department_user',
      suggestions: [
        {
          id: 'dept-gis',
          label: 'GIS hotspots',
          prompt: 'Identify major grievance hotspots.',
          category: 'gis',
        },
      ],
    })
    vi.mocked(copilotService.sendCopilotMessage).mockResolvedValue({
      conversation_id: 'cop_dept',
      response: 'हवेली तालुक्यात ३ प्रलंबित तक्रारी आहेत.',
      detected_language: 'Marathi',
      role: 'department_user',
      references: [],
      recommendations: [],
      draft_response: null,
      tool_calls: ['get_department_hotspots'],
      metadata: { is_ai_advisory: true },
    })

    render(
      <MemoryRouter initialEntries={['/department/overview']}>
        <LanguageProvider>
          <StaffCopilot />
        </LanguageProvider>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByTestId('staff-copilot-launcher'))
    await waitFor(() => expect(screen.getByText('Department Copilot')).toBeTruthy())

    selectThemedOptionByClick(screen.getByLabelText('Response Language'), 'Marathi')
    const input = screen.getByPlaceholderText('Ask in English, Hindi, or Marathi…')
    fireEvent.change(input, { target: { value: 'हॉटस्पॉट सांगा' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() =>
      expect(screen.getByText('हवेली तालुक्यात ३ प्रलंबित तक्रारी आहेत.')).toBeTruthy(),
    )
    expect(copilotService.sendCopilotMessage).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'Marathi', message: 'हॉटस्पॉट सांगा' }),
    )
  })
})
