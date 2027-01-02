import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VoiceInputButton } from '../components/VoiceInputButton'
import { ApiError } from '../services/apiClient'
import * as audioEncoding from '../services/audioEncoding'
import * as transcriptionService from '../services/transcriptionService'
import {
  FakeMediaRecorder,
  installVoiceEnv,
  removeVoiceEnv,
  type VoiceEnv,
} from './voiceTestUtils'

const RESULT: transcriptionService.TranscribeResponse = {
  success: true,
  transcript: 'आमच्या भागात पाणी येत नाही.',
  detected_language: 'Marathi',
  duration_seconds: 4.2,
  requires_user_review: true,
}

const speakButton = () => screen.getByRole('button', { name: /speak your complaint/i })

describe('VoiceInputButton (multilingual dictation)', () => {
  let env: VoiceEnv
  let transcribeSpy: ReturnType<typeof vi.spyOn>
  const onTranscript = vi.fn()

  beforeEach(() => {
    vi.restoreAllMocks()
    onTranscript.mockReset()
    env = installVoiceEnv()
    vi.spyOn(audioEncoding, 'convertToWav').mockResolvedValue(
      new Blob(['wav'], { type: 'audio/wav' }),
    )
    transcribeSpy = vi.spyOn(transcriptionService, 'transcribeAudio').mockResolvedValue(RESULT)
  })

  afterEach(() => {
    vi.useRealTimers()
    removeVoiceEnv()
  })

  it('is disabled with a typing hint when the browser has no microphone support', () => {
    removeVoiceEnv()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    expect(speakButton()).toBeDisabled()
    expect(screen.getByText(/not available in this browser/i)).toBeInTheDocument()
  })

  it('records only on click, then transcribes with the selected language hint', async () => {
    const user = userEvent.setup()
    render(<VoiceInputButton language="Marathi" onTranscript={onTranscript} />)
    expect(env.getUserMedia).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'तुमची तक्रार बोला' }))
    expect(env.getUserMedia).toHaveBeenCalledTimes(1)
    const stop = await screen.findByRole('button', { name: /रेकॉर्डिंग थांबवून/ })
    expect(screen.getByText(/रेकॉर्डिंग सुरू आहे/)).toBeInTheDocument()

    await user.click(stop)

    await waitFor(() => expect(onTranscript).toHaveBeenCalledWith(RESULT))
    expect(transcribeSpy).toHaveBeenCalledTimes(1)
    const [wav, language] = transcribeSpy.mock.calls[0]
    expect((wav as Blob).type).toBe('audio/wav')
    expect(language).toBe('Marathi')
    expect(env.trackStop).toHaveBeenCalled()
    expect(await screen.findByText(/वरचा मजकूर तपासा/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'तुमची तक्रार बोला' })).toBeEnabled()
  })

  it('shows a clear message when microphone permission is denied', async () => {
    removeVoiceEnv()
    env = installVoiceEnv(new DOMException('denied', 'NotAllowedError'))
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)

    await user.click(speakButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(/microphone access was blocked/i)
    expect(screen.getByRole('alert')).toHaveTextContent(/type your complaint/i)
    expect(onTranscript).not.toHaveBeenCalled()
    expect(speakButton()).toBeEnabled()
  })

  it('reports when no microphone device exists', async () => {
    removeVoiceEnv()
    env = installVoiceEnv(new DOMException('none', 'NotFoundError'))
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(/no microphone was found/i)
  })

  it('handles an empty recording without calling the server', async () => {
    FakeMediaRecorder.chunkContent = []
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /stop recording/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/no audio was captured/i)
    expect(transcribeSpy).not.toHaveBeenCalled()
    expect(onTranscript).not.toHaveBeenCalled()
  })

  it('shows the server message when no speech is detected (HTTP 422)', async () => {
    transcribeSpy.mockRejectedValue(new ApiError('We could not hear any speech.', 422))
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /stop recording/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not hear any speech/i)
    expect(onTranscript).not.toHaveBeenCalled()
    expect(speakButton()).toBeEnabled()
  })

  it('handles network failure with manual typing fallback', async () => {
    transcribeSpy.mockRejectedValue(new TypeError('Failed to fetch'))
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /stop recording/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i)
    expect(screen.getByRole('alert')).toHaveTextContent(/type your complaint/i)
  })

  it('shows a decode-specific error and skips upload when conversion fails', async () => {
    vi.spyOn(audioEncoding, 'convertToWav').mockRejectedValue(new Error('decode failed'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /stop recording/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not read the recording\. please record a little longer and try again/i,
    )
    expect(transcribeSpy).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith({
      errorName: 'Error',
      errorMessage: 'decode failed',
      recordingSizeBytes: expect.any(Number),
      recordingMimeType: 'audio/webm',
      elapsedSeconds: 2,
    })
  })

  it('rejects recordings shorter than one second without uploading', async () => {
    FakeMediaRecorder.recordingDurationMs = 500
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /stop recording/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /speak for at least one second/i,
    )
    expect(transcribeSpy).not.toHaveBeenCalled()
    expect(onTranscript).not.toHaveBeenCalled()
  })

  it('shows a specific message for AbortError', async () => {
    transcribeSpy.mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError'))
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /stop recording/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /transcription took too long\. please try a shorter message/i,
    )
    expect(onTranscript).not.toHaveBeenCalled()
  })

  it('cancel discards the recording and releases the microphone', async () => {
    const user = userEvent.setup()
    render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await user.click(await screen.findByRole('button', { name: /cancel/i }))

    expect(env.trackStop).toHaveBeenCalled()
    expect(transcribeSpy).not.toHaveBeenCalled()
    expect(onTranscript).not.toHaveBeenCalled()
    expect(speakButton()).toBeEnabled()
  })

  it('auto-stops and transcribes at the maximum duration', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    render(<VoiceInputButton onTranscript={onTranscript} />)

    fireEvent.click(speakButton())
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: /stop recording/i })).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(90_000)
    })

    await waitFor(() => expect(onTranscript).toHaveBeenCalledWith(RESULT))
    expect(FakeMediaRecorder.instances[0].state).toBe('inactive')
  })

  it('releases the microphone when unmounted mid-recording', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<VoiceInputButton onTranscript={onTranscript} />)
    await user.click(speakButton())
    await screen.findByRole('button', { name: /stop recording/i })

    unmount()

    expect(env.trackStop).toHaveBeenCalled()
    expect(transcribeSpy).not.toHaveBeenCalled()
  })
})
