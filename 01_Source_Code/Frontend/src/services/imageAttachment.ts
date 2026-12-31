export const MAX_IMAGE_ATTACHMENTS = 3
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_PREVIEW_IMAGE_BYTES = 1_000_000
export const MAX_LEGACY_IMAGE_BYTES = 1_000_000
export const MAX_IMAGE_DIMENSION = 1280

export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp'

export interface GrievanceAttachment {
  id: string
  filename: string
  mime_type: ImageMimeType
  data_base64: string
  size_bytes: number
  integrity_report?: import('./grievanceService').EvidenceIntegrityReport | null
}

export type ImageAttachmentErrorCode =
  | 'invalid_type'
  | 'too_large'
  | 'preview_too_large'
  | 'legacy_too_large'
  | 'processing_failed'

export class ImageAttachmentError extends Error {
  readonly code: ImageAttachmentErrorCode

  constructor(code: ImageAttachmentErrorCode) {
    super(
      code === 'legacy_too_large'
        ? 'This original photo requires private evidence storage; JSON attachments are limited to 1 MB.'
        : code,
    )
    this.code = code
    this.name = 'ImageAttachmentError'
  }
}

function isImageMimeType(value: string): value is ImageMimeType {
  return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp'
}

function sanitizeFilename(filename: string): string {
  const basename = filename.replace(/\\/g, '/').split('/').pop() ?? ''
  const safe = Array.from(basename)
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint >= 0x20 && !(codePoint >= 0x7f && codePoint <= 0x9f)
    })
    .join('')
    .trim()
    .replace(/^\.+/, '')
  return (safe || 'evidence').slice(0, 120)
}

function jpegFilename(filename: string): string {
  const basename = sanitizeFilename(filename)
  const stem = basename.replace(/\.[^.]*$/, '').slice(0, 115) || 'evidence'
  return `${stem}.jpg`
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunks: string[] = []
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)))
  }
  return btoa(chunks.join(''))
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    let url: string
    try {
      url = URL.createObjectURL(file)
    } catch {
      reject(new ImageAttachmentError('processing_failed'))
      return
    }

    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new ImageAttachmentError('processing_failed'))
    }
    image.src = url
  })
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new ImageAttachmentError('processing_failed'))
      },
      'image/jpeg',
      quality,
    )
  })
}

async function compressImage(image: HTMLImageElement): Promise<Blob> {
  let width = image.naturalWidth || image.width
  let height = image.naturalHeight || image.height
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(width, height))
  width = Math.max(1, Math.round(width * scale))
  height = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new ImageAttachmentError('processing_failed')

  const qualities = [0.8, 0.65, 0.5, 0.35]
  for (let resizeAttempt = 0; resizeAttempt < 8; resizeAttempt += 1) {
    canvas.width = width
    canvas.height = height
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)

    for (const quality of qualities) {
      const blob = await canvasToJpeg(canvas, quality)
      if (blob.size <= MAX_PREVIEW_IMAGE_BYTES) return blob
    }

    width = Math.max(1, Math.floor(width * 0.75))
    height = Math.max(1, Math.floor(height * 0.75))
  }

  throw new ImageAttachmentError('preview_too_large')
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export async function createImageAttachment(file: File): Promise<GrievanceAttachment> {
  if (!isImageMimeType(file.type)) {
    throw new ImageAttachmentError('invalid_type')
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageAttachmentError('too_large')
  }

  const image = await loadImage(file)
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const needsCompression =
    file.size > MAX_PREVIEW_IMAGE_BYTES || Math.max(width, height) > MAX_IMAGE_DIMENSION

  let blob: Blob = file
  let mimeType: ImageMimeType = file.type
  let filename = sanitizeFilename(file.name)

  if (needsCompression) {
    blob = await compressImage(image)
    mimeType = 'image/jpeg'
    filename = jpegFilename(file.name)
  }
  if (blob.size > MAX_PREVIEW_IMAGE_BYTES) {
    throw new ImageAttachmentError('preview_too_large')
  }

  return {
    id: createId(),
    filename,
    mime_type: mimeType,
    data_base64: arrayBufferToBase64(await blob.arrayBuffer()),
    size_bytes: blob.size,
  }
}

export async function createOriginalImageAttachment(
  file: File,
  attachment: GrievanceAttachment,
): Promise<GrievanceAttachment> {
  if (!isImageMimeType(file.type)) {
    throw new ImageAttachmentError('invalid_type')
  }
  if (file.size > MAX_LEGACY_IMAGE_BYTES) {
    throw new ImageAttachmentError('legacy_too_large')
  }

  return {
    ...attachment,
    filename: sanitizeFilename(file.name),
    mime_type: file.type,
    data_base64: arrayBufferToBase64(await file.arrayBuffer()),
    size_bytes: file.size,
  }
}
