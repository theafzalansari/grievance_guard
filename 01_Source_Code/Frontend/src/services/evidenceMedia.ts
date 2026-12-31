import {
  createImageAttachment,
  type GrievanceAttachment,
  type ImageMimeType,
  ImageAttachmentError,
} from './imageAttachment'

export const MAX_VIDEO_BYTES = 20 * 1024 * 1024
export const MAX_VIDEO_DURATION_SECONDS = 30
export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const

export type VideoMimeType = (typeof ALLOWED_VIDEO_MIME_TYPES)[number]

export interface SelectedVideoEvidence {
  id: string
  filename: string
  mime_type: VideoMimeType
  size_bytes: number
  duration_seconds: number | null
  previewUrl: string
  file: File
}

export interface EvidenceDraftBundle {
  attachments: GrievanceAttachment[]
  imageFiles: File[]
  video: SelectedVideoEvidence | null
}

export class VideoEvidenceError extends Error {
  readonly code: 'invalid_type' | 'too_large' | 'too_long' | 'processing_failed'

  constructor(code: 'invalid_type' | 'too_large' | 'too_long' | 'processing_failed') {
    super(code)
    this.code = code
    this.name = 'VideoEvidenceError'
  }
}

function resolveVideoMimeType(file: File): VideoMimeType | null {
  const raw = file.type.split(';', 1)[0].trim().toLowerCase()
  if (raw === 'video/mp4' || raw === 'video/webm' || raw === 'video/quicktime') {
    return raw
  }
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.mp4')) return 'video/mp4'
  if (lowerName.endsWith('.webm')) return 'video/webm'
  if (lowerName.endsWith('.mov')) return 'video/quicktime'
  return null
}

export async function probeVideoDuration(file: File): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null
  }
  return new Promise<number | null>((resolve) => {
    const videoEl = document.createElement('video')
    let settled = false
    let objectUrl = ''
    const finish = (dur: number | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl)
        } catch {
          // Ignore revoke failure
        }
      }
      resolve(dur)
    }

    const timer = setTimeout(() => finish(null), 2500)

    try {
      objectUrl = URL.createObjectURL(file)
    } catch {
      finish(null)
      return
    }

    videoEl.preload = 'metadata'
    videoEl.onloadedmetadata = () => {
      const dur = videoEl.duration
      if (Number.isFinite(dur) && dur > 0) {
        finish(Number(dur.toFixed(2)))
      } else {
        finish(null)
      }
    }
    videoEl.onerror = () => finish(null)
    videoEl.src = objectUrl
  })
}

export const evidenceProbes = {
  probeVideoDuration,
}

export async function createVideoEvidence(
  file: File,
  durationProbe: (f: File) => Promise<number | null> = evidenceProbes.probeVideoDuration,
): Promise<SelectedVideoEvidence> {
  const mimeType = resolveVideoMimeType(file)
  if (!mimeType) {
    throw new VideoEvidenceError('invalid_type')
  }
  if (file.size <= 0) {
    throw new VideoEvidenceError('processing_failed')
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new VideoEvidenceError('too_large')
  }

  const duration = await durationProbe(file)
  if (duration !== null && duration > MAX_VIDEO_DURATION_SECONDS) {
    throw new VideoEvidenceError('too_long')
  }

  let previewUrl = ''
  try {
    previewUrl = URL.createObjectURL(file)
  } catch {
    previewUrl = ''
  }

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `vid-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`

  return {
    id,
    filename: file.name || 'evidence-video.mp4',
    mime_type: mimeType,
    size_bytes: file.size,
    duration_seconds: duration,
    previewUrl,
    file,
  }
}

export async function attachmentToImageFile(attachment: GrievanceAttachment): Promise<File> {
  const binary = atob(attachment.data_base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new File([bytes], attachment.filename, { type: attachment.mime_type as ImageMimeType })
}

export async function processSelectedPhoto(file: File): Promise<GrievanceAttachment> {
  return createImageAttachment(file)
}

export { ImageAttachmentError }
