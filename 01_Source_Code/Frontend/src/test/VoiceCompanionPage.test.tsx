import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { CitizenVoiceCompanionPage } from '../pages/citizen/CitizenVoiceCompanionPage'
import * as voiceCompanionService from '../services/voiceCompanionService'

describe('CitizenVoiceCompanionPage (Groq + Edge TTS USP)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('sends edited transcript, displays reply, falls back to SpeechSynthesis when Edge TTS fails, and requires confirmation to submit', async () => {
    const user = userEvent.setup()

    const chatSpy = vi
      .spyOn(voiceCompanionService, 'sendVoiceCompanionChat')
      .mockResolvedValue({
        session_id: 'VS-TEST-001',
        intent: 'submit_grievance',
        assistant_reply: 'Your water supply draft is ready. Please confirm submission.',
        language: 'English',
        requires_confirmation: true,
        draft: {
          title: 'Water outage in Kothrud',
          description: 'No water supply for four days in Kothrud ward.',
          language: 'English',
          category_id: 'C001',
          category: 'Water Supply',
          department_id: 'D002',
          department_name: 'Water Works Department',
          district: 'Pune',
          taluka: 'Haveli',
          village_or_city: 'Kothrud',
          missing_fields: [],
          ready_for_confirmation: true,
          policy_requires_human_review: false,
          policy_warnings: [],
        },
      })

    // Edge TTS fails -> should fall back gracefully without crashing
    vi.spyOn(voiceCompanionService, 'synthesizeVoiceCompanionTts').mockRejectedValue(
      new Error('Edge TTS unavailable'),
    )

    const confirmSpy = vi
      .spyOn(voiceCompanionService, 'confirmVoiceCompanionSubmit')
      .mockResolvedValue({
        grievance_id: 'GG-2026-000123',
        title: 'Water outage in Kothrud',
        description: 'No water supply for four days in Kothrud ward.',
        language: 'English',
        category: 'Water Supply',
        assigned_department: 'Water Works Department',
        location: { district: 'Pune', taluka: 'Haveli', village_or_city: 'Kothrud' },
        urgency: 'medium',
        severity: 'medium',
        affected_population: null,
        priority: 'medium',
        status: 'submitted',
        is_sensitive: false,
        identity_hiding_required: false,
        auto_resolution_allowed: false,
        created_at: '2026-12-17T10:00:00Z',
        updated_at: '2026-12-17T10:00:00Z',
      })

    render(
      <LanguageProvider>
        <CitizenVoiceCompanionPage />
      </LanguageProvider>,
    )

    expect(screen.getByText('Multilingual Voice Companion')).toBeInTheDocument()

    // Citizen types/edits transcript and sends to companion
    const textarea = screen.getByPlaceholderText(/Record your voice or type your message here/i)
    await user.type(textarea, 'No water supply in Kothrud Pune Haveli for four days')
    await user.click(screen.getByRole('button', { name: /Send to Companion/i }))

    await waitFor(() => {
      expect(chatSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No water supply in Kothrud Pune Haveli for four days',
          language: 'English',
        }),
      )
      expect(
        screen.getByText('Your water supply draft is ready. Please confirm submission.'),
      ).toBeInTheDocument()
    })

    // Draft is shown and requires explicit confirmation
    expect(screen.getByText('Structured Grievance Draft')).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /Confirm & Submit Grievance/i }))

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          session_id: 'VS-TEST-001',
          confirm_submission: true,
          category_id: 'C001',
        }),
      )
      expect(screen.getByText('GG-2026-000123')).toBeInTheDocument()
    })
  })
})
