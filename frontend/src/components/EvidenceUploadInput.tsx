import { Camera, Plus, RefreshCw, RotateCcw, Video, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import { INTAKE_COPY } from '../data/intakeCopy'
import { TRANSLATIONS, type TranslationKey, type UiLanguage } from '../i18n/translations'
import {
  attachmentToImageFile,
  createVideoEvidence,
  processSelectedPhoto,
  type SelectedVideoEvidence,
  VideoEvidenceError,
} from '../services/evidenceMedia'
import type { GrievanceLanguage } from '../services/grievanceService'
import {
  ImageAttachmentError,
  MAX_IMAGE_ATTACHMENTS,
  type GrievanceAttachment,
} from '../services/imageAttachment'

export interface EvidenceUploadInputProps {
  attachments: GrievanceAttachment[]
  imageFiles: File[]
  video: SelectedVideoEvidence | null
  language: GrievanceLanguage
  onChange: (next: {
    attachments: GrievanceAttachment[]
    imageFiles: File[]
    video: SelectedVideoEvidence | null
  }) => void
  photoButtonLabel?: string
  videoButtonLabel?: string
  uploadProgress?: number | null
  uploadError?: string | null
  onRetryUpload?: () => void
  disabled?: boolean
}

function getPhotoError(error: unknown, copy: (typeof INTAKE_COPY)[GrievanceLanguage]): string {
  if (error instanceof ImageAttachmentError) {
    if (error.code === 'invalid_type') return copy.invalidPhotoTypeError
    if (error.code === 'too_large') return copy.photoTooLargeError
  }
  return copy.photoProcessingError
}

export function EvidenceUploadInput({
  attachments,
  imageFiles,
  video,
  language,
  onChange,
  photoButtonLabel,
  videoButtonLabel,
  uploadProgress = null,
  uploadError = null,
  onRetryUpload,
  disabled = false,
}: EvidenceUploadInputProps) {
  const uiLang: UiLanguage = language === 'Hindi' ? 'hi' : language === 'Marathi' ? 'mr' : 'en'
  const t = (key: TranslationKey): string => TRANSLATIONS[uiLang][key]
  const copy = INTAKE_COPY[language]
  const rootRef = useRef<HTMLDivElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const photosInputRef = useRef<HTMLInputElement>(null)
  const replacePhotoInputRef = useRef<HTMLInputElement>(null)
  const recordVideoInputRef = useRef<HTMLInputElement>(null)
  const chooseVideoInputRef = useRef<HTMLInputElement>(null)

  const [photoMenuOpen, setPhotoMenuOpen] = useState(false)
  const [videoMenuOpen, setVideoMenuOpen] = useState(false)
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!photoMenuOpen && !videoMenuOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setPhotoMenuOpen(false)
        setVideoMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPhotoMenuOpen(false)
        setVideoMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [photoMenuOpen, videoMenuOpen])

  const getVideoError = (caught: unknown): string => {
    if (caught instanceof VideoEvidenceError) {
      if (caught.code === 'invalid_type') return t('evidence.invalidVideoType')
      if (caught.code === 'too_large') return t('evidence.videoTooLarge')
      if (caught.code === 'too_long') return t('evidence.videoTooLong')
    }
    return t('evidence.videoProcessingError')
  }

  const syncNext = (
    nextAttachments: GrievanceAttachment[],
    nextImageFiles: File[],
    nextVideo: SelectedVideoEvidence | null,
  ) => {
    onChange({
      attachments: nextAttachments,
      imageFiles: nextImageFiles,
      video: nextVideo,
    })
  }

  const handlePhotoFiles = async (files: File[]) => {
    setError(null)
    const slots = Math.max(0, MAX_IMAGE_ATTACHMENTS - attachments.length)
    const tooMany = files.length > slots
    const filesToProcess = files.slice(0, slots)
    if (filesToProcess.length === 0) {
      if (tooMany) setError(copy.tooManyPhotosError)
      return
    }

    setProcessing(true)
    const addedAtts: GrievanceAttachment[] = []
    const addedFiles: File[] = []
    let processingError: string | null = null
    try {
      for (const file of filesToProcess) {
        try {
          const att = await processSelectedPhoto(file)
          addedAtts.push(att)
          addedFiles.push(await attachmentToImageFile(att))
        } catch (caught: unknown) {
          processingError ??= getPhotoError(caught, copy)
        }
      }
      if (addedAtts.length > 0) {
        syncNext(
          [...attachments, ...addedAtts],
          [...imageFiles, ...addedFiles],
          video,
        )
      }
    } finally {
      setProcessing(false)
    }
    setError(tooMany ? copy.tooManyPhotosError : processingError)
  }

  const handleReplacePhoto = async (file: File | undefined) => {
    if (!file || replaceIndex === null) return
    setError(null)
    setProcessing(true)
    try {
      const att = await processSelectedPhoto(file)
      const converted = await attachmentToImageFile(att)
      const nextAtts = attachments.map((item, idx) => (idx === replaceIndex ? att : item))
      const nextFiles = imageFiles.map((item, idx) => (idx === replaceIndex ? converted : item))
      syncNext(nextAtts, nextFiles, video)
    } catch (caught: unknown) {
      setError(getPhotoError(caught, copy))
    } finally {
      setReplaceIndex(null)
      setProcessing(false)
    }
  }

  const handleVideoFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setProcessing(true)
    try {
      const preparedVideo = await createVideoEvidence(file)
      if (video?.previewUrl) {
        try {
          URL.revokeObjectURL(video.previewUrl)
        } catch {
          // Ignore revoke failure
        }
      }
      syncNext(attachments, imageFiles, preparedVideo)
    } catch (caught: unknown) {
      setError(getVideoError(caught))
    } finally {
      setProcessing(false)
    }
  }

  const openPicker = (inputRef: RefObject<HTMLInputElement | null>) => {
    setPhotoMenuOpen(false)
    setVideoMenuOpen(false)
    inputRef.current?.click()
  }

  const handlePhotoInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setPhotoMenuOpen(false)
    void handlePhotoFiles(files)
  }

  const handleVideoInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    setVideoMenuOpen(false)
    void handleVideoFile(file)
  }

  return (
    <div ref={rootRef} className="relative flex flex-col gap-2.5 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              aria-label={photoButtonLabel ?? copy.addPhotoLabel}
              aria-expanded={photoMenuOpen}
              aria-haspopup="menu"
              disabled={processing || disabled}
              onClick={() => {
                setVideoMenuOpen(false)
                setPhotoMenuOpen((prev) => !prev)
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded px-2.5 type-body-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface)] disabled:opacity-60"
            >
              <Camera size={15} strokeWidth={1.75} aria-hidden="true" />
              <Plus size={11} strokeWidth={2} aria-hidden="true" />
              <span>{photoButtonLabel ?? copy.addPhotoLabel}</span>
            </button>

            {photoMenuOpen && (
              <div
                role="menu"
                aria-label={photoButtonLabel ?? copy.addPhotoLabel}
                className="absolute bottom-full left-0 z-20 mb-1 flex min-w-40 flex-col rounded border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-1 shadow-lg"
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
          </div>

          <div className="relative">
            <button
              type="button"
              aria-label={videoButtonLabel ?? t('evidence.uploadVideoBtn')}
              aria-expanded={videoMenuOpen}
              aria-haspopup="menu"
              disabled={processing || disabled}
              onClick={() => {
                setPhotoMenuOpen(false)
                setVideoMenuOpen((prev) => !prev)
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded px-2.5 type-body-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface)] disabled:opacity-60"
            >
              <Video size={15} strokeWidth={1.75} aria-hidden="true" />
              <Plus size={11} strokeWidth={2} aria-hidden="true" />
              <span>{videoButtonLabel ?? t('evidence.uploadVideoBtn')}</span>
            </button>

            {videoMenuOpen && (
              <div
                role="menu"
                aria-label={videoButtonLabel ?? t('evidence.uploadVideoBtn')}
                className="absolute bottom-full left-0 z-20 mb-1 flex min-w-40 flex-col rounded border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openPicker(recordVideoInputRef)}
                  className="rounded px-3 py-2 text-left type-body-sm hover:bg-[var(--color-surface)]"
                >
                  {t('evidence.recordVideo')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openPicker(chooseVideoInputRef)}
                  className="rounded px-3 py-2 text-left type-body-sm hover:bg-[var(--color-surface)]"
                >
                  {t('evidence.chooseVideo')}
                </button>
              </div>
            )}
          </div>
        </div>

        {processing && (
          <span className="type-body-xs text-[var(--color-muted)]" role="status">
            {t('evidence.processingMedia')}
          </span>
        )}
      </div>

      <p className="m-0 type-body-xs text-[var(--color-muted)]">{t('evidence.limitsHint')}</p>

      {/* Hidden inputs supporting desktop pickers & mobile camera/video capture */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        aria-label={copy.cameraLabel}
        className="sr-only"
        onChange={handlePhotoInputChange}
      />
      <input
        ref={photosInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        aria-label={copy.photosLabel}
        className="sr-only"
        onChange={handlePhotoInputChange}
      />
      <input
        ref={replacePhotoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Replace photo input"
        className="sr-only"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          void handleReplacePhoto(f)
        }}
      />
      <input
        ref={recordVideoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        capture="environment"
        aria-label={t('evidence.recordVideo')}
        className="sr-only"
        onChange={handleVideoInputChange}
      />
      <input
        ref={chooseVideoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        aria-label={t('evidence.chooseVideo')}
        className="sr-only"
        onChange={handleVideoInputChange}
      />

      {attachments.length > 0 && (
        <ul
          aria-label={copy.attachedPhotosLabel}
          className="m-0 flex list-none flex-wrap gap-2 p-0"
        >
          {attachments.slice(0, MAX_IMAGE_ATTACHMENTS).map((attachment, idx) => (
            <li
              key={attachment.id}
              className="relative flex flex-col gap-1 rounded border border-[var(--color-hairline)] p-1"
              style={{ backgroundColor: 'var(--color-surface)' }}
            >
              <div className="relative h-16 w-16 overflow-hidden rounded">
                <img
                  src={`data:${attachment.mime_type};base64,${attachment.data_base64}`}
                  alt={attachment.filename}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`${copy.removePhotoLabel} ${attachment.filename}`}
                  onClick={() => {
                    setError(null)
                    syncNext(
                      attachments.filter((_, i) => i !== idx),
                      imageFiles.filter((_, i) => i !== idx),
                      video,
                    )
                  }}
                  className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-canvas)] text-[var(--color-ink)] shadow"
                >
                  <X size={12} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                disabled={disabled || processing}
                onClick={() => {
                  setReplaceIndex(idx)
                  replacePhotoInputRef.current?.click()
                }}
                aria-label={`${t('evidence.replaceBtn')} ${attachment.filename}`}
                className="inline-flex items-center justify-center gap-1 rounded px-1 py-0.5 type-body-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              >
                <RotateCcw size={10} aria-hidden="true" />
                <span>{t('evidence.replaceBtn')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {video && (
        <div
          className="flex flex-col gap-2 rounded border border-[var(--color-hairline)] p-2.5"
          style={{ backgroundColor: 'var(--color-surface)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="type-body-xs font-semibold text-[var(--color-ink)]">
                {video.filename}
              </span>
              <span className="type-body-xs text-[var(--color-muted)]">
                {(video.size_bytes / (1024 * 1024)).toFixed(2)} MB
                {video.duration_seconds !== null ? ` · ${video.duration_seconds}s` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled || processing}
                onClick={() => openPicker(chooseVideoInputRef)}
                className="inline-flex items-center gap-1 rounded border border-[var(--color-hairline)] px-2 py-1 type-body-xs text-[var(--color-ink)] hover:bg-[var(--color-canvas)]"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>{t('evidence.replaceBtn')}</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-label={`${t('evidence.removeBtn')} ${video.filename}`}
                onClick={() => {
                  setError(null)
                  if (video.previewUrl) {
                    try {
                      URL.revokeObjectURL(video.previewUrl)
                    } catch {
                      // Ignore
                    }
                  }
                  syncNext(attachments, imageFiles, null)
                }}
                className="inline-flex items-center gap-1 rounded border border-[var(--color-hairline)] px-2 py-1 type-body-xs text-[var(--color-ink)] hover:bg-[var(--color-canvas)]"
              >
                <X size={12} aria-hidden="true" />
                <span>{t('evidence.removeBtn')}</span>
              </button>
            </div>
          </div>
          {video.previewUrl && (
            <video
              controls
              preload="metadata"
              src={video.previewUrl}
              aria-label={video.filename}
              className="max-h-48 w-full rounded bg-black"
            />
          )}
        </div>
      )}

      {uploadProgress !== null && uploadProgress >= 0 && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between type-body-xs text-[var(--color-muted)]">
            <span>{t('evidence.uploadingProgress')}</span>
            <span>{uploadProgress}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={uploadProgress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface)]"
          >
            <div
              className="h-full bg-[var(--color-primary)] transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {(error || uploadError) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" className="m-0 type-body-xs text-[var(--color-primary)]">
            {error || uploadError}
          </p>
          {uploadError && onRetryUpload && (
            <button
              type="button"
              disabled={disabled}
              onClick={onRetryUpload}
              className="inline-flex items-center gap-1 rounded border border-[var(--color-primary)] px-2.5 py-1 type-body-xs font-semibold text-[var(--color-primary)]"
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>{t('evidence.retryBtn')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
