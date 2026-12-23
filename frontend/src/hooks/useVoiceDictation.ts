import { useCallback, useEffect, useRef, useState } from 'react'
import {
  convertToWav,
  createAudioContext,
  isAudioDecodingSupported,
} from '../services/audioEncoding'
import { ApiError } from '../services/apiClient'
import type { GrievanceLanguage } from '../services/grievanceService'
import {
  MAX_RECORDING_SECONDS,
  transcribeAudio,
  type TranscribeResponse,
} from '../services/transcriptionService'

export type VoiceStatus = 'idle' | 'requesting' | 'recording' | 'processing'
type ProcessingStage = 'decode' | 'transcription' | 'callback'

const MIN_RECORDING_SECONDS = 1
const SHORT_RECORDING_ERROR = 'Please speak for at least one second before stopping.'
const DECODE_ERROR = 'We could not read the recording. Please record a little longer and try again.'
const TIMEOUT_ERROR = 'Transcription took too long. Please try a shorter message.'

function getErrorDetails(err: unknown): { name: string; message: string } {
  if (err instanceof Error) return { name: err.name, message: err.message }
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    return { name: err.name, message: err.message }
  }
  return { name: 'UnknownError', message: 'Unknown processing error' }
}

interface UseVoiceDictationOptions {
  language?: GrievanceLanguage
  maxSeconds?: number
  onTranscript: (result: TranscribeResponse) => void
}

export function isVoiceInputSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined' &&
    isAudioDecodingSupported()
  )
}

function describeMicrophoneError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access was blocked. Allow microphone permission in your browser settings to dictate.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No microphone was found on this device.'
  }
  if (name === 'NotReadableError') {
    return 'Your microphone is being used by another app. Close it and try again.'
  }
  return 'We could not start recording on this device.'
}

function describeProcessingError(err: unknown, stage: ProcessingStage): string {
  if (err instanceof ApiError && err.status === 408) return TIMEOUT_ERROR
  if (getErrorDetails(err).name === 'AbortError') return TIMEOUT_ERROR
  if (stage === 'decode') return DECODE_ERROR
  if (err instanceof ApiError) return err.message
  if (err instanceof TypeError) {
    return 'Could not reach the server. Please check your connection.'
  }
  return 'We could not process the recording. Please try again.'
}

/** Records microphone audio, converts it to WAV, and requests a transcript for user review. */
export function useVoiceDictation({
  language,
  maxSeconds = MAX_RECORDING_SECONDS,
  onTranscript,
}: UseVoiceDictationOptions) {
  const [status, setStatus] = useState<VoiceStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [lastTranscript, setLastTranscript] = useState<TranscribeResponse | null>(null)
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const cancelledRef = useRef(false)
  const elapsedRef = useRef(0)
  const recordingStartedAtRef = useRef<number | null>(null)
  const onTranscriptRef = useRef(onTranscript)
  const languageRef = useRef(language)

  useEffect(() => {
    onTranscriptRef.current = onTranscript
    languageRef.current = language
  })

  const releaseMedia = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setActiveStream(null)
  }, [])

  const releaseAudioContext = useCallback(() => {
    const context = audioContextRef.current
    audioContextRef.current = null
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined)
    }
  }, [])

  const processRecording = useCallback(
    async (recording: Blob, elapsedSeconds: number) => {
      if (recording.size === 0) {
        releaseAudioContext()
        setError('No audio was captured. Please check your microphone and try again.')
        setStatus('idle')
        return
      }
      if (elapsedSeconds < MIN_RECORDING_SECONDS) {
        releaseAudioContext()
        setError(SHORT_RECORDING_ERROR)
        setStatus('idle')
        return
      }
      const controller = new AbortController()
      abortRef.current = controller
      let stage: ProcessingStage = 'decode'
      try {
        const wav = await convertToWav(recording, audioContextRef.current ?? undefined)
        stage = 'transcription'
        const result = await transcribeAudio(wav, languageRef.current, controller.signal)
        if (cancelledRef.current) return
        setLastTranscript(result)
        stage = 'callback'
        onTranscriptRef.current(result)
      } catch (err: unknown) {
        if (cancelledRef.current || controller.signal.aborted) return
        if (import.meta.env.DEV) {
          const error = getErrorDetails(err)
          console.error({
            errorName: error.name,
            errorMessage: error.message,
            recordingSizeBytes: recording.size,
            recordingMimeType: recording.type,
            elapsedSeconds: Number(elapsedSeconds.toFixed(2)),
          })
        }
        setError(describeProcessingError(err, stage))
      } finally {
        abortRef.current = null
        releaseAudioContext()
        if (!cancelledRef.current) setStatus('idle')
      }
    },
    [releaseAudioContext],
  )

  const stop = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  }, [])

  const cancel = useCallback(() => {
    cancelledRef.current = true
    abortRef.current?.abort()
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    recorderRef.current = null
    releaseMedia()
    releaseAudioContext()
    chunksRef.current = []
    recordingStartedAtRef.current = null
    setElapsedSeconds(0)
    setStatus('idle')
  }, [releaseAudioContext, releaseMedia])

  const start = useCallback(async () => {
    if (status !== 'idle') return
    if (!isVoiceInputSupported()) {
      setError('Voice input is not supported in this browser.')
      return
    }
    cancelledRef.current = false
    setError(null)
    setLastTranscript(null)
    setElapsedSeconds(0)
    setStatus('requesting')

    try {
      const context = createAudioContext()
      audioContextRef.current = context
      if (context.state === 'suspended') await context.resume()
    } catch {
      releaseAudioContext()
      setError('We could not start recording on this device.')
      setStatus('idle')
      return
    }
    if (cancelledRef.current) {
      releaseAudioContext()
      return
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      })
    } catch (err: unknown) {
      releaseAudioContext()
      setError(describeMicrophoneError(err))
      setStatus('idle')
      return
    }
    if (cancelledRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      releaseAudioContext()
      return
    }

    try {
      const recorder = new MediaRecorder(stream)
      streamRef.current = stream
      setActiveStream(stream)
      recorderRef.current = recorder
      chunksRef.current = []

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm'
        const startedAt = recordingStartedAtRef.current
        recordingStartedAtRef.current = null
        const recordingDuration =
          startedAt === null ? elapsedRef.current : Math.max(0, (Date.now() - startedAt) / 1000)
        releaseMedia()
        recorderRef.current = null
        if (cancelledRef.current) return
        setStatus('processing')
        void processRecording(new Blob(chunksRef.current, { type }), recordingDuration)
      }

      recordingStartedAtRef.current = Date.now()
      recorder.start()
      setStatus('recording')
      elapsedRef.current = 0
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1
        setElapsedSeconds(elapsedRef.current)
        if (elapsedRef.current >= maxSeconds) stop()
      }, 1000)
    } catch {
      stream.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      recordingStartedAtRef.current = null
      releaseAudioContext()
      setError('We could not start recording on this device.')
      setStatus('idle')
    }
  }, [maxSeconds, processRecording, releaseAudioContext, releaseMedia, status, stop])

  useEffect(() => cancel, [cancel])

  return {
    status,
    error,
    elapsedSeconds,
    maxSeconds,
    lastTranscript,
    stream: activeStream,
    isSupported: isVoiceInputSupported(),
    start,
    stop,
    cancel,
  }
}
