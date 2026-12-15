import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeWav, mixToMono, resampleLinear, convertToWav } from '../services/audioEncoding'
import {
  appendTranscript,
  MAX_COMPLAINT_CHARS,
  transcribeAudio,
} from '../services/transcriptionService'

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('transcribeAudio', () => {
  it('posts raw WAV with language hint and returns the transcript', async () => {
    const body = { success: true, transcript: 'हमारे इलाके में पानी नहीं आ रहा।', detected_language: 'Hindi' }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const wav = new Blob(['wav'], { type: 'audio/wav' })
    const result = await transcribeAudio(wav, 'Hindi')

    expect(result.transcript).toBe(body.transcript)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/api\/v1\/ai\/intake\/transcribe\?language=Hindi$/)
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('audio/wav')
    expect(init.body).toBe(wav)
  })

  it('omits the language query for auto-detect and surfaces API errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ detail: 'No speech heard.' }), { status: 422 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(transcribeAudio(new Blob(['x']))).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: 'No speech heard.',
    })
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('language=')
  })
})

describe('appendTranscript', () => {
  it('joins with a single space, ignores empty transcripts, and clamps length', () => {
    expect(appendTranscript('', 'पाणी नाही')).toBe('पाणी नाही')
    expect(appendTranscript('Hello ', ' world ')).toBe('Hello world')
    expect(appendTranscript('keep', '   ')).toBe('keep')
    expect(appendTranscript('a'.repeat(MAX_COMPLAINT_CHARS), 'more')).toHaveLength(MAX_COMPLAINT_CHARS)
  })
})

describe('audio encoding', () => {
  it('encodes 16-bit mono PCM WAV with a valid header and clamped samples', async () => {
    const blob = encodeWav(new Float32Array([1, -1, 0, 2]), 16000)
    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(44 + 4 * 2)

    const view = new DataView(await readBlob(blob))
    const text = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(o + i)))
    expect(text(0)).toBe('RIFF')
    expect(text(8)).toBe('WAVE')
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint16(34, true)).toBe(16)
    expect([44, 46, 48, 50].map((o) => view.getInt16(o, true))).toEqual([32767, -32768, 0, 32767])
  })

  it('mixes channels to mono and resamples to the target rate', () => {
    const mono = mixToMono([new Float32Array([1, 0]), new Float32Array([0, 1])])
    expect(Array.from(mono)).toEqual([0.5, 0.5])
    expect(mixToMono([])).toHaveLength(0)
    expect(resampleLinear(new Float32Array(48000), 48000, 16000)).toHaveLength(16000)
    const same = new Float32Array([1, 2])
    expect(resampleLinear(same, 16000, 16000)).toBe(same)
  })

  it('converts a decoded recording to 16 kHz WAV', async () => {
    const close = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal(
      'AudioContext',
      class {
        close = close
        decodeAudioData = vi.fn().mockResolvedValue({
          numberOfChannels: 2,
          sampleRate: 48000,
          getChannelData: () => new Float32Array(4800).fill(0.25),
        })
      },
    )
    const recording = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } as unknown as Blob

    const wav = await convertToWav(recording)

    expect(wav.type).toBe('audio/wav')
    expect(wav.size).toBe(44 + 1600 * 2)
    expect(close).toHaveBeenCalled()
  })

  it('resumes a suspended context and decodes a copy of the recording buffer', async () => {
    const source = new ArrayBuffer(8)
    const resume = vi.fn().mockResolvedValue(undefined)
    const decodeAudioData = vi.fn().mockResolvedValue({
      numberOfChannels: 1,
      sampleRate: 16000,
      getChannelData: () => new Float32Array(1600).fill(0.25),
    })
    const context = {
      state: 'suspended',
      resume,
      decodeAudioData,
      close: vi.fn().mockResolvedValue(undefined),
    } as unknown as AudioContext
    const recording = { arrayBuffer: () => Promise.resolve(source) } as unknown as Blob

    await convertToWav(recording, context)

    expect(resume).toHaveBeenCalledOnce()
    expect(decodeAudioData).toHaveBeenCalledOnce()
    expect(decodeAudioData.mock.calls[0][0]).not.toBe(source)
    expect(decodeAudioData.mock.calls[0][0]).toEqual(source)
  })

  it('rejects when the browser cannot decode audio', async () => {
    vi.stubGlobal('AudioContext', undefined)
    await expect(convertToWav(new Blob(['x']))).rejects.toThrow(/not supported/i)
  })
})
