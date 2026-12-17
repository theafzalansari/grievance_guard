import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider, useLanguage } from '../contexts/LanguageContext'
import { CitizenLoginPage } from '../pages/CitizenLoginPage'
import { PortalSelectionPage } from '../pages/PortalSelectionPage'
import { StaffLoginPage } from '../pages/StaffLoginPage'
import * as authService from '../services/authService'

function TranslatedProbe() {
  const { t } = useLanguage()
  return (
    <div>
      <LanguageSwitcher />
      <h1>{t('landing.heroTitle')}</h1>
    </div>
  )
}

describe('Phase 12 Separate Portals & Full EN/HI/MR Translation', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('renders PortalSelectionPage with Citizen Login and Staff Login cards', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LanguageProvider>
          <PortalSelectionPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Select Your GrievanceGuard Portal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Citizen Login/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Staff Login/i })).toBeInTheDocument()
  })

  it('blocks staff user on CitizenLoginPage and directs to Staff Portal', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    vi.spyOn(authService, 'loginUser').mockResolvedValue({
      authenticated: true,
      user: {
        user_id: 'USR-OFF1',
        full_name: 'Officer One',
        email: 'officer@gov.in',
        role: 'officer',
        is_active: true,
        created_at: '2026-12-17T08:00:00Z',
        updated_at: '2026-12-17T08:00:00Z',
      },
    })
    const logoutSpy = vi.spyOn(authService, 'logoutUser').mockResolvedValue({ logged_out: true })

    render(
      <MemoryRouter initialEntries={['/citizen/login']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/citizen/login" element={<CitizenLoginPage />} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('citizen@example.com'), 'officer@gov.in')
    await user.type(screen.getByPlaceholderText('••••••••'), 'OfficerPass123!')
    const btns = screen.getAllByRole('button', { name: /Sign In/i })
    await user.click(btns[btns.length - 1])

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalled()
      expect(screen.getByText('Staff accounts must sign in through the Staff Portal.')).toBeInTheDocument()
    })
  })

  it('redirects officer from StaffLoginPage to /app/overview', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    vi.spyOn(authService, 'loginUser').mockResolvedValue({
      authenticated: true,
      user: {
        user_id: 'USR-OFF2',
        full_name: 'Officer Two',
        email: 'officer2@gov.in',
        role: 'officer',
        is_active: true,
        created_at: '2026-12-17T08:00:00Z',
        updated_at: '2026-12-17T08:00:00Z',
      },
    })

    render(
      <MemoryRouter initialEntries={['/staff/login']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/staff/login" element={<StaffLoginPage />} />
              <Route path="/app/overview" element={<div>Officer Overview Target</div>} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('staff@grievanceguard.gov'), 'officer2@gov.in')
    await user.type(screen.getByPlaceholderText('••••••••'), 'OfficerPass123!')
    const btns = screen.getAllByRole('button', { name: /Sign In/i })
    await user.click(btns[btns.length - 1])

    await waitFor(() => {
      expect(screen.getByText('Officer Overview Target')).toBeInTheDocument()
    })
  })

  it('switches UI language across English, Hindi, and Marathi and persists choice', async () => {
    const user = userEvent.setup()
    render(
      <LanguageProvider>
        <TranslatedProbe />
      </LanguageProvider>,
    )

    expect(screen.getByText('Every Grievance Deserves to Be Heard.')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Website language'), 'hi')
    expect(screen.getByText('हर शिकायत सुने जाने योग्य है।')).toBeInTheDocument()
    expect(window.localStorage.getItem('gg_ui_language_v1')).toBe('hi')

    await user.selectOptions(screen.getByLabelText('Website language'), 'mr')
    expect(screen.getByText('प्रत्येक तक्रारीची दखल घेतली गेली पाहिजे.')).toBeInTheDocument()
    expect(window.localStorage.getItem('gg_ui_language_v1')).toBe('mr')
  })
})
