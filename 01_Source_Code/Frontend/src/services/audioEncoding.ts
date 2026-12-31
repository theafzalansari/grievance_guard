/** Browser-side conversion of recorded audio to 16 kHz mono 16-bit PCM WAV. */

export const TARGET_SAMPLE_RATE = 16000

export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0)
  if (channels.length === 1) return channels[0]
  const length = channels[0].length
  const mono = new Float32Array(length)
  for (const channel of channels) {
    for (let i = 0; i < length; i += 1) mono[i] += channel[i] / channels.length
  }
  return mono
}

export function resampleLinear(
  samples: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples
  const outLength = Math.max(1, Math.round((samples.length * toRate) / fromRate))
  const out = new Float32Array(outLength)
  const ratio = fromRate / toRate
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio
    const index = Math.floor(position)
    const next = Math.min(index + 1, samples.length - 1)
    const fraction = position - index
    out[i] = samples[Math.min(index, samples.length - 1)] * (1 - fraction) + samples[next] * fraction
  }
  return out
}

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const dataBytes = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i))
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, dataBytes, true)

  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

type AudioContextCtor = new () => AudioContext

export function isAudioDecodingSupported(): boolean {
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }
  return Boolean(w.AudioContext || w.webkitAudioContext)
}

export function createAudioContext(): AudioContext {
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }
  const Ctor = w.AudioContext ?? w.webkitAudioContext
  if (!Ctor) throw new Error('Audio decoding is not supported in this browser.')
  return new Ctor()
}

/** Decode a MediaRecorder blob (webm/ogg/mp4) and re-encode it as 16 kHz mono WAV. */
export async function convertToWav(recording: Blob, context?: AudioContext): Promise<Blob> {
  const audioContext = context ?? createAudioContext()
  try {
    if (audioContext.state === 'suspended') await audioContext.resume()
    const recordedData = await recording.arrayBuffer()
    const decoded = await audioContext.decodeAudioData(recordedData.slice(0))
    const channels: Float32Array[] = []
    for (let i = 0; i < decoded.numberOfChannels; i += 1) channels.push(decoded.getChannelData(i))
    const mono = resampleLinear(mixToMono(channels), decoded.sampleRate, TARGET_SAMPLE_RATE)
    return encodeWav(mono, TARGET_SAMPLE_RATE)
  } finally {
    if (!context) void audioContext.close().catch(() => undefined)
  }
}
