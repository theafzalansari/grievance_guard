import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { HomepageFaqAssistant } from '../components/landing/HomepageFaqAssistant'
import { LandingFooter } from '../components/landing/LandingFooter'
import { TypewriterHeadline } from '../components/landing/TypewriterHeadline'
import { AuthProvider } from '../contexts/AuthContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import * as faqService from '../services/faqService'
import { selectThemedOption } from './themedSelectHelpers'

describe('Homepage FAQ Assistant, Two-Line Typewriter & 3D Footer', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('renders two-line TypewriterHeadline with cursor pinned to line 2 and translates EN -> HI -> MR', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LanguageProvider>
          <LanguageSwitcher />
          <TypewriterHeadline />
        </LanguageProvider>
      </MemoryRouter>,
    )

    expect(screen.getAllByText('Every Grievance Deserves').length).toBeGreaterThan(0)
    const line2 = screen.getByTestId('typewriter-animated-line')
    expect(line2.querySelector('[data-testid="typewriter-cursor"]')).not.toBeNull()

    const langSelect = screen.getByLabelText('Website language')
    await selectThemedOption(user, langSelect, 'hi')
    expect(screen.getAllByText('हर शिकायत को हक है').length).toBeGreaterThan(0)

    await selectThemedOption(user, langSelect, 'mr')
    expect(screen.getAllByText('प्रत्येक तक्रारीला हक्क आहे').length).toBeGreaterThan(0)
  })

  it('opens HomepageFaqAssistant, calls mocked FAQ API, handles voice fallback, and retries on error', async () => {
    const spy = vi
      .spyOn(faqService, 'askHomepageFaq')
      .mockRejectedValueOnce(new Error('Temporary network error'))
      .mockResolvedValueOnce({
        answer: 'You can track your grievance using its unique tracking ID.',
        detected_language: 'en',
        matched_faq_ids: ['grievance_tracking'],
        suggested_questions: ['How does GrievanceGuard work?'],
        source: 'groq_grounded',
        used_groq: true,
      })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <HomepageFaqAssistant />
        </LanguageProvider>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'FAQ Assistant' }))
    expect(screen.getByRole('dialog', { name: 'GrievanceGuard FAQ Assistant' })).toBeTruthy()

    // Graceful degradation when browser SpeechRecognition is unavailable in jsdom
    fireEvent.click(screen.getByRole('button', { name: 'Speak question' }))
    expect(screen.getByText(/Voice input is not supported in this browser/i)).toBeTruthy()

    // Send a starter question -> triggers first mocked rejection -> Retry succeeds
    fireEvent.click(screen.getByRole('button', { name: 'How can I track a submitted grievance?' }))
    await waitFor(() => {
      expect(screen.getByText('Temporary network error')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(
        screen.getByText('You can track your grievance using its unique tracking ID.'),
      ).toBeTruthy()
    })
    expect(spy).toHaveBeenCalledTimes(2)
    expect(screen.getByText('AI Grounded FAQ')).toBeTruthy()
  })

  it('renders LandingFooter with oversized 3D GRIEVANCEGUARD wordmark', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <LanguageProvider>
            <LandingFooter />
          </LanguageProvider>
        </AuthProvider>
      </MemoryRouter>,
    )

    const wordmark = screen.getByTestId('footer-3d-wordmark')
    expect(wordmark.textContent).toContain('GRIEVANCEGUARD')
  })
})
