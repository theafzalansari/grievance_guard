import { vi } from 'vitest'

/** Minimal MediaRecorder stand-in: stop() flushes `chunkContent` then fires onstop. */
export class FakeMediaRecorder {
  static chunkContent: string[] = ['fake-audio-bytes']
  static instances: FakeMediaRecorder[] = []
  static recordingDurationMs = 2000
  static advanceClock: (() => void) | null = null

  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null

  stream: MediaStream

  constructor(stream: MediaStream) {
    this.stream = stream
    FakeMediaRecorder.instances.push(this)
  }

  start() {
    this.state = 'recording'
  }

  stop() {
    if (this.state === 'inactive') return
    this.state = 'inactive'
    FakeMediaRecorder.advanceClock?.()
    const content = FakeMediaRecorder.chunkContent
    if (content.length > 0) this.ondataavailable?.({ data: new Blob(content) })
    this.onstop?.()
  }
}

export interface VoiceEnv {
  getUserMedia: ReturnType<typeof vi.fn>
  trackStop: ReturnType<typeof vi.fn>
}

/** Install fake browser audio APIs. Pass `rejectWith` to simulate getUserMedia failure. */
export function installVoiceEnv(rejectWith?: DOMException): VoiceEnv {
  FakeMediaRecorder.chunkContent = ['fake-audio-bytes']
  FakeMediaRecorder.instances = []
  FakeMediaRecorder.recordingDurationMs = 2000
  let now = 1000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  FakeMediaRecorder.advanceClock = () => {
    now += FakeMediaRecorder.recordingDurationMs
  }
  const trackStop = vi.fn()
  const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream
  const getUserMedia = rejectWith
    ? vi.fn().mockRejectedValue(rejectWith)
    : vi.fn().mockResolvedValue(stream)

  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running' as AudioContextState
      close = vi.fn().mockResolvedValue(undefined)
      resume = vi.fn().mockResolvedValue(undefined)
    },
  )
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  })
  return { getUserMedia, trackStop }
}

export function removeVoiceEnv() {
  FakeMediaRecorder.advanceClock = null
  vi.unstubAllGlobals()
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
  vi.restoreAllMocks()
}
