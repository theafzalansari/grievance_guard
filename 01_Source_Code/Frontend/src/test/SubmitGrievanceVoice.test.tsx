import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../contexts/LanguageContext'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'
import * as aiIntakeService from '../services/aiIntakeService'
import * as audioEncoding from '../services/audioEncoding'
import * as grievanceService from '../services/grievanceService'
import * as referenceService from '../services/referenceService'
import * as transcriptionService from '../services/transcriptionService'
import { FakeMediaRecorder, installVoiceEnv, removeVoiceEnv } from './voiceTestUtils'

const TRANSCRIPT = 'आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही.'

async function dictate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /speak your complaint/i }))
  await user.click(await screen.findByRole('button', { name: /stop recording/i }))
}

describe('SubmitGrievancePage voice dictation', () => {
  let analyzeSpy: ReturnType<typeof vi.spyOn>
  let createSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    installVoiceEnv()
    vi.spyOn(referenceService, 'fetchCategories').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(referenceService, 'fetchDepartments').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
      total_pages: 1,
    })
    vi.spyOn(audioEncoding, 'convertToWav').mockResolvedValue(new Blob(['wav']))
    analyzeSpy = vi.spyOn(aiIntakeService, 'analyzeComplaintWithAI')
    createSpy = vi.spyOn(grievanceService, 'createGrievance')
  })

  afterEach(() => removeVoiceEnv())

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/submit-grievance']}>
        <Routes>
          <Route path="/submit-grievance" element={<LanguageProvider><SubmitGrievancePage /></LanguageProvider>} />
        </Routes>
      </MemoryRouter>,
    )

  it('inserts the transcript into the editable draft without analyzing or submitting', async () => {
    const transcribeSpy = vi.spyOn(transcriptionService, 'transcribeAudio').mockResolvedValue({
      success: true,
      transcript: TRANSCRIPT,
      detected_language: 'Marathi',
      duration_seconds: 5,
      requires_user_review: true,
    })
    const user = userEvent.setup()
    renderPage()

    await dictate(user)

    const textarea = await screen.findByDisplayValue(TRANSCRIPT)
    expect(textarea).toBeEnabled()
    expect(transcribeSpy).toHaveBeenCalledTimes(1)
    // Detected language aligns the intake language
    expect(await screen.findByRole('heading', { name: 'तक्रार नोंदवा' })).toBeInTheDocument()

    // Citizen can edit the transcript before any analysis
    await user.type(textarea, ' कृपया लवकर लक्ष द्या.')
    expect(textarea).toHaveValue(`${TRANSCRIPT} कृपया लवकर लक्ष द्या.`)

    expect(analyzeSpy).not.toHaveBeenCalled()
    expect(createSpy).not.toHaveBeenCalled()
  })

  it('appends dictation to text the citizen already typed', async () => {
    vi.spyOn(transcriptionService, 'transcribeAudio').mockResolvedValue({
      success: true,
      transcript: 'Streetlight is broken.',
      detected_language: 'English',
      duration_seconds: 3,
      requires_user_review: true,
    })
    const user = userEvent.setup()
    renderPage()

    await user.type(screen.getByLabelText(/your complaint in your own words/i), 'Garbage not collected.')
    await dictate(user)

    await waitFor(() =>
      expect(screen.getByLabelText(/your complaint in your own words/i)).toHaveValue(
        'Garbage not collected. Streetlight is broken.',
      ),
    )
  })

  it('keeps manual typing available when transcription fails', async () => {
    vi.spyOn(transcriptionService, 'transcribeAudio').mockRejectedValue(
      new TypeError('Failed to fetch'),
    )
    const user = userEvent.setup()
    renderPage()

    await dictate(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i)

    const textarea = screen.getByLabelText(/your complaint in your own words/i)
    await user.type(textarea, 'Manual fallback text')
    expect(textarea).toHaveValue('Manual fallback text')
    expect(analyzeSpy).not.toHaveBeenCalled()
  })

  it.each([
    ['decode failure', 'We could not read the recording.', 'decode'],
    ['short recording', 'speak for at least one second', 'short'],
    ['request timeout', 'Transcription took too long.', 'timeout'],
  ] as const)(
    'keeps manual typing available after %s',
    async (_name, expectedMessage, failure) => {
      const transcribeSpy = vi.spyOn(transcriptionService, 'transcribeAudio')
      if (failure === 'decode') {
        vi.spyOn(audioEncoding, 'convertToWav').mockRejectedValue(
          new DOMException('Invalid media data.', 'EncodingError'),
        )
      } else if (failure === 'short') {
        FakeMediaRecorder.recordingDurationMs = 500
      } else {
        transcribeSpy.mockRejectedValue(
          new DOMException('The operation was aborted.', 'AbortError'),
        )
      }

      const user = userEvent.setup()
      renderPage()
      await dictate(user)

      expect(await screen.findByRole('alert')).toHaveTextContent(expectedMessage)
      const textarea = screen.getByLabelText(/your complaint in your own words/i)
      await user.type(textarea, 'Manual fallback text')
      expect(textarea).toHaveValue('Manual fallback text')
      expect(analyzeSpy).not.toHaveBeenCalled()
      expect(createSpy).not.toHaveBeenCalled()

      if (failure === 'decode' || failure === 'short') {
        expect(transcribeSpy).not.toHaveBeenCalled()
      } else {
        expect(transcribeSpy).toHaveBeenCalledTimes(1)
      }
    },
  )
})
