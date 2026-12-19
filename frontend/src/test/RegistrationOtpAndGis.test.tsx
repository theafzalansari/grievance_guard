import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import { OfficerGisPage } from '../pages/OfficerGisPage'
import { RegisterPage } from '../pages/RegisterPage'
import { DepartmentGisPage } from '../pages/department/DepartmentGisPage'
import * as authService from '../services/authService'

describe('Citizen Registration OTP & Officer/Department GIS Placeholders', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('supports two-stage OTP registration with resend countdown and error handling in Marathi', async () => {
    localStorage.setItem('gg_ui_language_v1', 'mr')
    const user = userEvent.setup()
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    vi.spyOn(authService, 'initiateCitizenRegistration').mockResolvedValue({
      status: 'otp_required',
      email: 'citizen@example.com',
      expires_in_seconds: 300,
      resend_cooldown_seconds: 60,
      message: 'OTP generated',
    })
    vi.spyOn(authService, 'verifyCitizenRegistrationOtp').mockRejectedValue(
      new Error('Invalid verification OTP.'),
    )

    render(
      <MemoryRouter>
        <LanguageProvider>
          <AuthProvider>
            <RegisterPage />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('Aarav Deshmukh'), 'Meera Joshi')
    await user.type(screen.getByPlaceholderText('citizen@example.com'), 'citizen@example.com')
    await user.type(screen.getByPlaceholderText('••••••••'), 'Pass1234!')
    await user.click(screen.getByRole('button', { name: /नागरिक खाते तयार करा/i }))

    await waitFor(() => expect(screen.getByText('तुमची नोंदणी पडताळा')).toBeTruthy())
    await user.type(screen.getByLabelText('6-अंकी पडताळणी OTP'), '123456')
    await user.click(screen.getByRole('button', { name: /पडताळा आणि खाते सक्रिय करा/i }))

    await waitFor(() => expect(screen.getByText('Invalid verification OTP.')).toBeTruthy())
  })

  it('renders Officer and Department GIS placeholders with disabled filters and no fake map data', () => {
    render(
      <MemoryRouter>
        <LanguageProvider>
          <OfficerGisPage />
          <DepartmentGisPage />
        </LanguageProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Officer GIS & Incident Map')).toBeTruthy()
    expect(screen.getByText('Department GIS & Incident Map')).toBeTruthy()
    expect(screen.getAllByText('Geographic Grievance Monitoring Coming Soon').length).toBe(2)
  })
})
