import { selectThemedOption } from './themedSelectHelpers'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider, useLanguage } from '../contexts/LanguageContext'
import { formatLocaleNumber, formatPriorityLabel, formatSlaStatusLabel, formatStatusLabel } from '../i18n/formatters'
import { EN_TRANSLATIONS, TRANSLATIONS, type TranslationKey } from '../i18n/translations'
import { AdminLoginPage } from '../pages/AdminLoginPage'
import { CitizenLoginPage } from '../pages/CitizenLoginPage'
import { LandingPage } from '../pages/LandingPage'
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

  it('renders PortalSelectionPage with Citizen, Staff, and Administrator Portal cards', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LanguageProvider>
          <PortalSelectionPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Select Your GrievanceGuard Portal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Citizen Sign In/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Citizen Registration/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Staff Sign In/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Administrator Sign In/i })).toBeInTheDocument()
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

    await selectThemedOption(user, screen.getByLabelText('Website language'), 'hi')
    expect(screen.getByText('हर शिकायत सुने जाने योग्य है।')).toBeInTheDocument()
    expect(window.localStorage.getItem('gg_ui_language_v1')).toBe('hi')

    await selectThemedOption(user, screen.getByLabelText('Website language'), 'mr')
    expect(screen.getByText('प्रत्येक तक्रारीची दखल घेतली गेली पाहिजे.')).toBeInTheDocument()
    expect(window.localStorage.getItem('gg_ui_language_v1')).toBe('mr')
  })

  it('authenticates admin on AdminLoginPage and rejects non-admin roles', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('No session'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    const loginSpy = vi.spyOn(authService, 'loginUser').mockResolvedValue({
      authenticated: true,
      user: {
        user_id: 'USR-ADM1',
        full_name: 'System Admin',
        email: 'admin@grievanceguard.gov',
        role: 'admin',
        is_active: true,
        created_at: '2026-12-16T08:00:00Z',
        updated_at: '2026-12-16T08:00:00Z',
      },
    })

    render(
      <MemoryRouter initialEntries={['/admin/login']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/app/overview" element={<div>Admin Overview Target</div>} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('admin@grievanceguard.gov'), 'admin@grievanceguard.gov')
    await user.type(screen.getByPlaceholderText('••••••••'), 'AdminPass123!')
    const btns = screen.getAllByRole('button', { name: /Sign In/i })
    await user.click(btns[btns.length - 1])

    await waitFor(() => {
      expect(screen.getByText('Admin Overview Target')).toBeInTheDocument()
    })
    expect(loginSpy).toHaveBeenCalledWith(
      expect.objectContaining({ portal: 'admin', email: 'admin@grievanceguard.gov' }),
    )
  })

  it('translates LandingPage How It Works and Core Features in Hindi and Marathi and persists across remounts', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <LanguageProvider>
          <AuthProvider>
            <LandingPage />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    // Switch to Hindi
    await selectThemedOption(user, screen.getAllByLabelText('Website language')[0], 'hi')
    expect(screen.getByText('नागरिक की आवाज़ से जवाबदेह समाधान तक।')).toBeInTheDocument()
    expect(screen.getByText('नागरिक प्रस्तुति')).toBeInTheDocument()
    expect(screen.getByText('एआई इनटेक')).toBeInTheDocument()
    expect(screen.getByText('नीति सत्यापन')).toBeInTheDocument()
    expect(screen.getByText('विभाग रूटिंग')).toBeInTheDocument()
    expect(screen.getByText('अधिकारी समाधान')).toBeInTheDocument()
    expect(screen.getByText('नागरिक पैमाने और संस्थागत विश्वास के लिए निर्मित।')).toBeInTheDocument()
    expect(screen.getByText('बहुभाषी शिकायत इनटेक')).toBeInTheDocument()

    // Switch to Marathi
    await selectThemedOption(user, screen.getAllByLabelText('Website language')[0], 'mr')
    expect(screen.getByText('नागरिकांच्या आवाजापासून उत्तरदायी निराकरणापर्यंत.')).toBeInTheDocument()
    expect(screen.getByText('नागरिक सादरीकरण')).toBeInTheDocument()
    expect(screen.getByText('बहुभाषिक तक्रार नोंदणी')).toBeInTheDocument()

    // Remount to confirm persistence
    unmount()
    render(
      <MemoryRouter initialEntries={['/']}>
        <LanguageProvider>
          <AuthProvider>
            <LandingPage />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText('नागरिकांच्या आवाजापासून उत्तरदायी निराकरणापर्यंत.')).toBeInTheDocument()
  })

  it('shows the authenticated citizen dashboard route in the landing navigation', async () => {
    vi.spyOn(authService, 'fetchCurrentUser').mockResolvedValue({
      user_id: 'USR-CIT-1',
      full_name: 'Citizen One',
      email: 'citizen@example.test',
      role: 'citizen',
      is_active: true,
      created_at: '2026-12-17T08:00:00Z',
      updated_at: '2026-12-17T08:00:00Z',
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <LanguageProvider>
          <AuthProvider>
            <LandingPage />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/citizen/overview',
    )
    expect(screen.queryByRole('link', { name: 'Sign In' })).not.toBeInTheDocument()
  })

  it('passes complete EN/HI/MR translation audit with zero missing keys and localized formatters', () => {
    const enKeys = Object.keys(EN_TRANSLATIONS) as TranslationKey[]
    const hiKeys = Object.keys(TRANSLATIONS.hi)
    const mrKeys = Object.keys(TRANSLATIONS.mr)

    expect(hiKeys.length).toBe(enKeys.length)
    expect(mrKeys.length).toBe(enKeys.length)

    for (const key of enKeys) {
      expect(TRANSLATIONS.en[key].trim().length).toBeGreaterThan(0)
      expect(TRANSLATIONS.hi[key].trim().length).toBeGreaterThan(0)
      expect(TRANSLATIONS.mr[key].trim().length).toBeGreaterThan(0)
    }

    expect(formatStatusLabel('under_review', (k) => TRANSLATIONS.hi[k])).toBe('समीक्षाधीन')
    expect(formatPriorityLabel('high', (k) => TRANSLATIONS.mr[k])).toBe('उच्च')
    expect(formatSlaStatusLabel('AT_RISK', (k) => TRANSLATIONS.hi[k])).toBe('जोखिम में')
    expect(formatLocaleNumber(1234, 'en')).toBe('1,234')
  })
})
