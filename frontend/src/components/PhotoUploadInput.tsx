import { Camera, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import { INTAKE_COPY } from '../data/intakeCopy'
import type { GrievanceLanguage } from '../services/grievanceService'
import {
  createImageAttachment,
  ImageAttachmentError,
  MAX_IMAGE_ATTACHMENTS,
  type GrievanceAttachment,
} from '../services/imageAttachment'

interface PhotoUploadInputProps {
  attachments: GrievanceAttachment[]
  language: GrievanceLanguage
  onChange: (attachments: GrievanceAttachment[]) => void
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

  const handleFiles = async (files: File[]) => {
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
      if (added.length > 0) onChange([...attachments, ...added])
    } finally {
      setProcessing(false)
    }

    setError(tooMany ? copy.tooManyPhotosError : processingError)
  }

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setMenuOpen(false)
    void handleFiles(files)
  }

  const openPicker = (inputRef: RefObject<HTMLInputElement | null>) => {
    setMenuOpen(false)
    inputRef.current?.click()
  }

  return (
    <div ref={rootRef} className="relative flex flex-col gap-2 px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label={buttonLabel ?? copy.addPhotoLabel}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          disabled={processing || disabled}
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded px-2.5 type-body-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface)] disabled:opacity-60"
        >
          <Camera size={15} strokeWidth={1.75} aria-hidden="true" />
          <Plus size={11} strokeWidth={2} aria-hidden="true" />
          {buttonLabel ?? copy.addPhotoLabel}
        </button>
        {processing && (
          <span className="type-body-xs text-[var(--color-muted)]" role="status">
            {copy.processingPhotosLabel}
          </span>
        )}
      </div>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        aria-label={copy.cameraLabel}
        className="sr-only"
        onChange={handleInputChange}
      />
      <input
        ref={photosInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        aria-label={copy.photosLabel}
        className="sr-only"
        onChange={handleInputChange}
      />

      {menuOpen && (
        <div
          role="menu"
          aria-label={copy.addPhotoLabel}
          className="absolute bottom-full left-2 z-20 mb-1 flex min-w-36 flex-col rounded border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => openPicker(cameraInputRef)}
            className="rounded px-3 py-2 text-left type-body-sm hover:bg-[var(--color-surface)]"
          >
            {copy.cameraLabel}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => openPicker(photosInputRef)}
            className="rounded px-3 py-2 text-left type-body-sm hover:bg-[var(--color-surface)]"
          >
            {copy.photosLabel}
          </button>
        </div>
      )}

      {attachments.length > 0 && (
        <ul
          aria-label={copy.attachedPhotosLabel}
          className="m-0 flex list-none flex-wrap gap-2 p-0"
        >
          {attachments.slice(0, MAX_IMAGE_ATTACHMENTS).map((attachment) => (
            <li
              key={attachment.id}
              className="relative h-16 w-16 overflow-hidden rounded border border-[var(--color-hairline)]"
            >
              <img
                src={`data:${attachment.mime_type};base64,${attachment.data_base64}`}
                alt={attachment.filename}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label={`${copy.removePhotoLabel} ${attachment.filename}`}
                onClick={() => {
                  setError(null)
                  onChange(attachments.filter((item) => item.id !== attachment.id))
                }}
                className="absolute right-0.5 top-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-canvas)] text-[var(--color-ink)] shadow"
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
