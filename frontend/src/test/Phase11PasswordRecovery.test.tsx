import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage'
import { LoginPage } from '../pages/LoginPage'
import { ResetPasswordPage } from '../pages/ResetPasswordPage'
import * as authService from '../services/authService'

describe('Phase 11 Password Recovery UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('navigates from LoginPage Forgot password link to /forgot-password and submits', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(new Error('Unauthorized'))
    vi.spyOn(authService, 'refreshSession').mockRejectedValue(new Error('No session'))
    const reqSpy = vi.spyOn(authService, 'requestPasswordReset').mockResolvedValue({
      message: 'If an active account with that email exists, a password reset link has been sent.',
    })

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('link', { name: /Forgot password\?/i }))
    await waitFor(() => expect(screen.getByText('Reset Your Password')).toBeInTheDocument())

    await user.type(screen.getByPlaceholderText('you@example.com'), 'citizen@example.com')
    await user.click(screen.getByRole('button', { name: /Send Reset Link/i }))

    await waitFor(() => {
      expect(reqSpy).toHaveBeenCalledWith('citizen@example.com')
      expect(
        screen.getByText(/If an active account with that email exists, a password reset link has been sent\./i),
      ).toBeInTheDocument()
    })
  })

  it('shows invalid link state on ResetPasswordPage when token is missing', () => {
    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(
      screen.getByText(/This password reset link is invalid or missing a recovery token\./i),
    ).toBeInTheDocument()
  })

  it('validates password mismatch and resets password on ResetPasswordPage', async () => {
    const user = userEvent.setup()
    const resetSpy = vi.spyOn(authService, 'confirmPasswordReset').mockResolvedValue({
      message: 'Your password has been reset. Please sign in with your new password.',
    })

    render(
      <MemoryRouter initialEntries={['/reset-password?token=valid_reset_token_1234567890']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('Min 8 chars, letter & number'), 'StrongPass123')
    await user.type(screen.getByPlaceholderText('Re-enter new password'), 'MismatchPass123')
    await user.click(screen.getByRole('button', { name: /Reset Password/i }))

    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
    expect(resetSpy).not.toHaveBeenCalled()

    await user.clear(screen.getByPlaceholderText('Re-enter new password'))
    await user.type(screen.getByPlaceholderText('Re-enter new password'), 'StrongPass123')
    await user.click(screen.getByRole('button', { name: /Reset Password/i }))

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith('valid_reset_token_1234567890', 'StrongPass123')
      expect(
        screen.getByText(/Your password has been reset\. Please sign in with your new password\./i),
      ).toBeInTheDocument()
    })
  })

  it('shows expired/invalid token error returned by backend on ResetPasswordPage', async () => {
    const user = userEvent.setup()
    vi.spyOn(authService, 'confirmPasswordReset').mockRejectedValue(
      new Error('This password reset link is invalid or has expired.'),
    )

    render(
      <MemoryRouter initialEntries={['/reset-password?token=expired_reset_token_1234567890']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.type(screen.getByPlaceholderText('Min 8 chars, letter & number'), 'StrongPass123')
    await user.type(screen.getByPlaceholderText('Re-enter new password'), 'StrongPass123')
    await user.click(screen.getByRole('button', { name: /Reset Password/i }))

    await waitFor(() => {
      expect(
        screen.getByText('This password reset link is invalid or has expired.'),
      ).toBeInTheDocument()
    })
  })
})
