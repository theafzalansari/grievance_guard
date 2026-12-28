import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { HeroShowcaseCarousel } from '../components/landing/HeroShowcaseCarousel'
import { TypewriterHeadline } from '../components/landing/TypewriterHeadline'
import { LanguageProvider } from '../contexts/LanguageContext'
import { selectThemedOption } from './themedSelectHelpers'

describe('Hero Typewriter Language Switching & 4-Slide Civic Showcase', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('updates TypewriterHeadline prefix and suffix cleanly when switching EN -> HI -> MR -> EN', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LanguageProvider>
          <LanguageSwitcher />
          <TypewriterHeadline />
        </LanguageProvider>
      </MemoryRouter>,
    )

    const langSelect = screen.getByLabelText('Website language')
    expect(screen.getAllByText(/Every Grievance Deserves/).length).toBeGreaterThan(0)

    await selectThemedOption(user, langSelect, 'hi')
    expect(screen.getAllByText(/हर शिकायत को हक है/).length).toBeGreaterThan(0)

    await selectThemedOption(user, langSelect, 'mr')
    expect(screen.getAllByText(/प्रत्येक तक्रारीला हक्क आहे/).length).toBeGreaterThan(0)

    await selectThemedOption(user, langSelect, 'en')
    expect(screen.getAllByText(/Every Grievance Deserves/).length).toBeGreaterThan(0)
  })

  it('cycles through all 4 visual showcase slides manually and translates in Hindi', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LanguageProvider>
          <LanguageSwitcher />
          <HeroShowcaseCarousel />
        </LanguageProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Report a Civic Issue')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(screen.getByText('Speak Your Language')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(screen.getByText('Intelligent Department Routing')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(screen.getByText('From Complaint to Resolution')).toBeTruthy()

    await selectThemedOption(user, screen.getByLabelText('Website language'), 'hi')
    expect(screen.getByText('शिकायत से समाधान तक')).toBeTruthy()
  })
})
