import { useLanguage } from '../contexts/LanguageContext'
import { Camera, Plus, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { INTAKE_COPY } from '../data/intakeCopy'
import type { GrievanceLanguage } from '../services/grievanceService'
import {
  createImageAttachment,
  ImageAttachmentError,
  MAX_IMAGE_ATTACHMENTS,
  MAX_IMAGE_BYTES,
  type GrievanceAttachment,
} from '../services/imageAttachment'
import type { EvidenceCaptureSource } from '../services/grievanceService'

interface PhotoUploadInputProps {
  attachments: GrievanceAttachment[]
  language: GrievanceLanguage
  onChange: (attachments: GrievanceAttachment[], captureSource?: EvidenceCaptureSource) => void
  buttonLabel?: string
  disabled?: boolean
}

function getProcessingError(error: unknown, copy: (typeof INTAKE_COPY)[GrievanceLanguage]): string {
  if (error instanceof ImageAttachmentError) {
    if (error.code === 'invalid_type') return copy.invalidPhotoTypeError
    if (error.code === 'too_large') return copy.photoTooLargeError
  }
  return copy.photoProcessingError
}

export function PhotoUploadInput({
  attachments,
  language,
  onChange,
  buttonLabel,
  disabled = false,
}: PhotoUploadInputProps) {
  const { t } = useLanguage()
  const copy = INTAKE_COPY[language]
  const rootRef = useRef<HTMLDivElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const photosInputRef = useRef<HTMLInputElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!menuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const handleFiles = async (
    files: File[],
    captureSource: EvidenceCaptureSource = 'gallery_upload',
  ) => {
    if (disabled || processing) return
    setError(null)
    const slots = Math.max(0, MAX_IMAGE_ATTACHMENTS - attachments.length)
    const tooMany = files.length > slots
    const filesToProcess = files.slice(0, slots)
    if (filesToProcess.length === 0) {
      if (tooMany) setError(copy.tooManyPhotosError)
      return
    }

    setProcessing(true)
    const added: GrievanceAttachment[] = []
    let processingError: string | null = null
    try {
      for (const file of filesToProcess) {
        try {
          added.push(await createImageAttachment(file))
        } catch (caught: unknown) {
          processingError ??= getProcessingError(caught, copy)
        }
      }
      if (added.length > 0) onChange([...attachments, ...added], captureSource)
    } finally {
      setProcessing(false)
    }

    setError(tooMany ? copy.tooManyPhotosError : processingError)
  }

  const openPicker = (inputRef: RefObject<HTMLInputElement | null>) => {
    setMenuOpen(false)
    inputRef.current?.click()
  }

  return (
    <div ref={rootRef} className="relative flex flex-col gap-2 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          aria-label={buttonLabel ?? copy.addPhotoLabel}
          title={buttonLabel}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          disabled={processing || disabled}
          onClick={() => setMenuOpen((open) => !open)}
          onDragOver={event => event.preventDefault()}
          onDrop={event => {
            event.preventDefault()
            setMenuOpen(false)
            void handleFiles(Array.from(event.dataTransfer.files), 'gallery_upload')
          }}
          className={buttonLabel
            ? 'flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--color-hairline-strong)] py-6 text-sm font-semibold hover:bg-[var(--color-surface)] disabled:opacity-60'
            : "inline-flex min-h-9 items-center gap-1.5 rounded px-2.5 type-body-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface)] disabled:opacity-60"}
        >
          {buttonLabel ? (
            <>
              <span className="grid size-10 place-items-center rounded-full bg-[var(--color-surface-soft)]"><Upload size={18} /></span>
              {t('portal.upload')}
              <span className="type-body-xs">{buttonLabel}</span>
              <span className="type-body-xs text-[var(--color-muted)]">JPEG · PNG · WebP / {MAX_IMAGE_BYTES / (1024 * 1024)} MB × {MAX_IMAGE_ATTACHMENTS}</span>
            </>
          ) : (
            <>
              <Camera size={15} strokeWidth={1.75} aria-hidden="true" />
              <Plus size={11} strokeWidth={2} aria-hidden="true" />
              {copy.addPhotoLabel}
            </>
          )}
        </button>
        {processing && (
          <span className="type-body-xs text-[var(--color-muted)]" role="status">
            {copy.processingPhotosLabel}
          </span>
        )}
      </div>
      <p className="m-0 type-body-xs text-[var(--color-muted)]">
        Only fresh photos clicked within the last 5 hours are accepted for fast verification.
        Screenshots, WhatsApp forwards, and downloaded images will be flagged or rejected.
      </p>

      <input
        ref={cameraInputRef}
        type="file"
        disabled={disabled || processing}
        accept="image/*"
        capture="environment"
        aria-label={copy.cameraLabel}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          setMenuOpen(false)
          void handleFiles(files, 'live_camera')
        }}
      />
      <input
        ref={photosInputRef}
        type="file"
        disabled={disabled || processing}
        accept="image/*"
        multiple
        aria-label={copy.photosLabel}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          setMenuOpen(false)
          void handleFiles(files, 'gallery_upload')
        }}
      />

      {menuOpen && (
        <div
          role="menu"
          aria-label={copy.addPhotoLabel}
          className="absolute bottom-full left-2 z-20 mb-1 flex min-w-36 flex-col rounded-xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-1"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => openPicker(cameraInputRef)}
            className="rounded px-3 py-2 text-left type-body-sm hover:bg-[var(--color-surface)]"
          >
            Take Live Photo
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => openPicker(photosInputRef)}
            className="rounded px-3 py-2 text-left type-body-sm hover:bg-[var(--color-surface)]"
          >
            Choose from Gallery
          </button>
        </div>
      )}

      {attachments.length > 0 && (
        <ul
          aria-label={copy.attachedPhotosLabel}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {attachments.slice(0, MAX_IMAGE_ATTACHMENTS).map((attachment) => (
            <li
              key={attachment.id}
              className="flex min-w-0 items-center gap-3 rounded-xl p-2 border border-[var(--color-hairline)]"
            >
              <img
                src={`data:${attachment.mime_type};base64,${attachment.data_base64}`}
                alt={attachment.filename}
                className="size-11 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-xs font-medium" title={attachment.filename}>{attachment.filename}</p>
                <span className="type-body-xs tabular-nums text-[var(--color-muted)]">{(attachment.size_bytes / 1000).toFixed(1)} kB</span>
                <div aria-hidden="true" className="mt-1 h-0.5 rounded-full bg-[var(--status-green-text)]" />
              </div>
              <button
                disabled={processing || disabled}
                type="button"
                aria-label={`${copy.removePhotoLabel} ${attachment.filename}`}
                onClick={() => {
                  setError(null)
                  onChange(attachments.filter((item) => item.id !== attachment.id))
                }}
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--color-canvas)] text-[var(--color-ink)]"
              >
                <X size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="m-0 type-body-xs text-[var(--color-primary)]">
          {error}
        </p>
      )}
    </div>
  )
}
