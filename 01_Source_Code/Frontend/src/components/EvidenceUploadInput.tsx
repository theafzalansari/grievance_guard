import { Camera, Plus, RefreshCw, RotateCcw, Video, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, RefObject } from 'react'
import { EvidenceTimes } from './EvidenceIntegrityBadge'
import { INTAKE_COPY } from '../data/intakeCopy'
import { TRANSLATIONS, type TranslationKey, type UiLanguage } from '../i18n/translations'
import {
  createVideoEvidence,
  processSelectedPhoto,
  type SelectedVideoEvidence,
  VideoEvidenceError,
} from '../services/evidenceMedia'
import {
  precheckEvidencePhoto,
  type EvidenceCaptureSource,
  type EvidencePrecheckResponse,
  type GrievanceLanguage,
} from '../services/grievanceService'
import {
  ImageAttachmentError,
  MAX_IMAGE_ATTACHMENTS,
  type GrievanceAttachment,
} from '../services/imageAttachment'

export interface EvidenceUploadInputProps {
  attachments: GrievanceAttachment[]
  imageFiles: File[]
  captureSources?: EvidenceCaptureSource[]
  video: SelectedVideoEvidence | null
  language: GrievanceLanguage
  onChange: (next: {
    attachments: GrievanceAttachment[]
    imageFiles: File[]
    captureSources: EvidenceCaptureSource[]
    video: SelectedVideoEvidence | null
  }) => void
  photoButtonLabel?: string
  videoButtonLabel?: string
  uploadProgress?: number | null
  uploadError?: string | null
  onRetryUpload?: () => void
  disabled?: boolean
  precheckEnabled?: boolean
  onIntegrityBlockingChange?: (blocked: boolean) => void
}

type PhotoPrecheckState =
  | { status: 'checking' }
  | EvidencePrecheckResponse

const EMPTY_CHECKS: EvidencePrecheckResponse['checks'] = {
  format_valid: false,
  has_camera_make_model: false,
  has_camera_settings: false,
  has_capture_time: false,
  within_age_limit: false,
  no_editing_software: false,
  not_duplicate: true,
}

async function photoDigest(file: File) {
  const bytes = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function duplicateResponse(): EvidencePrecheckResponse {
  return {
    ...unavailablePrecheckResponse(),
    uploaded_at: '',
    is_duplicate: true,
    checks: { ...EMPTY_CHECKS, not_duplicate: false },
    reasons: ['This exact image is already attached to this complaint.'],
  }
}

function unavailablePrecheckResponse(): EvidencePrecheckResponse {
  return {
    status: 'rejected',
    is_real_camera: false,
    captured_at: null,
    uploaded_at: new Date().toISOString(),
    camera_make: null,
    camera_model: null,
    is_duplicate: false,
    checks: EMPTY_CHECKS,
    reasons: ['Unable to verify this photo right now. Replace or remove it to continue.'],
  }
}

function getPhotoError(error: unknown, copy: (typeof INTAKE_COPY)[GrievanceLanguage]): string {
  if (error instanceof ImageAttachmentError) {
    if (error.code === 'invalid_type') return copy.invalidPhotoTypeError
    if (error.code === 'too_large') return copy.photoTooLargeError
    if (error.code === 'legacy_too_large') return error.message
    if (error.code === 'preview_too_large') return copy.photoProcessingError
  }
  return copy.photoProcessingError
}

export function EvidenceUploadInput({
  attachments,
  imageFiles,
  captureSources = [],
  video,
  language,
  onChange,
  photoButtonLabel,
  videoButtonLabel,
  uploadProgress = null,
  uploadError = null,
  onRetryUpload,
  disabled = false,
  precheckEnabled = false,
  onIntegrityBlockingChange,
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
  const dialogRef = useRef<HTMLDivElement>(null)
  // Insertion order keeps an existing photo authoritative even when replacing an earlier slot.
  const digests = useRef(new Map<string, Promise<string | null>>())
  const duplicates = useRef(new Map<string, string>())
  const precheckControllersRef = useRef<Map<string, AbortController>>(new Map())
  const precheckStatesRef = useRef<Record<string, PhotoPrecheckState>>({})

  const [photoMenuOpen, setPhotoMenuOpen] = useState(false)
  const [videoMenuOpen, setVideoMenuOpen] = useState(false)
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [precheckStates, setPrecheckStates] = useState<Record<string, PhotoPrecheckState>>({})
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [dialogPhotoId, setDialogPhotoId] = useState<string | null>(null)

  const updatePrecheckState = (photoId: string, state: PhotoPrecheckState | null) => {
    const next = { ...precheckStatesRef.current }
    if (state) next[photoId] = state
    else delete next[photoId]
    precheckStatesRef.current = next
    setPrecheckStates(next)
  }

  const integrityBlocked = precheckEnabled && (processing || attachments.some(item => {
    const state = precheckStates[item.id]
    return state?.status !== 'verified_camera' || !state.is_real_camera
  }))

  useEffect(() => {
    onIntegrityBlockingChange?.(integrityBlocked)
  }, [integrityBlocked, onIntegrityBlockingChange])

  useEffect(() => {
    if (!precheckEnabled) return
    const selectedIds = new Set(attachments.map((item) => item.id))
    for (const id of digests.current.keys()) {
      if (!selectedIds.has(id)) digests.current.delete(id)
    }
    for (const [id, original] of duplicates.current) {
      if (!selectedIds.has(id) || !selectedIds.has(original)) {
        duplicates.current.delete(id)
        digests.current.delete(id)
        updatePrecheckState(id, null)
      }
    }
    for (const photoId of Object.keys(precheckStatesRef.current)) {
      if (selectedIds.has(photoId)) continue
      precheckControllersRef.current.get(photoId)?.abort()
      precheckControllersRef.current.delete(photoId)
      updatePrecheckState(photoId, null)
    }

    attachments.forEach((attachment, index) => {
      if (precheckStatesRef.current[attachment.id]) return
      const imageFile = imageFiles[index]
      const controller = new AbortController()
      precheckControllersRef.current.set(attachment.id, controller)
      updatePrecheckState(attachment.id, { status: 'checking' })
      onIntegrityBlockingChange?.(true)

      const check = async (): Promise<EvidencePrecheckResponse> => {
        if (!imageFile) return unavailablePrecheckResponse()
        const others = [...digests.current.entries()]
        const digest = digests.current.get(attachment.id) ?? photoDigest(imageFile).catch(() => null)
        digests.current.set(attachment.id, digest)
        const hash = await digest
        if (!hash) return unavailablePrecheckResponse()
        for (const [id, other] of others) {
          if (id !== attachment.id && await other === hash && digests.current.has(id) &&
              !duplicates.current.has(id) && !controller.signal.aborted) {
            duplicates.current.set(attachment.id, id)
            return duplicateResponse()
          }
        }
        if (controller.signal.aborted) return unavailablePrecheckResponse()
        return precheckEvidencePhoto(imageFile, controller.signal, captureSources[index] ?? 'gallery_upload')
      }

      void check()
        .then((result) => {
          if (controller.signal.aborted) return
          updatePrecheckState(attachment.id, result)
          if (result.status !== 'verified_camera' || !result.is_real_camera) {
            setDialogPhotoId(attachment.id)
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return
          const unavailable = unavailablePrecheckResponse()
          updatePrecheckState(attachment.id, unavailable)
          onIntegrityBlockingChange?.(true)
          setDialogPhotoId(attachment.id)
        })
        .finally(() => {
          if (precheckControllersRef.current.get(attachment.id) === controller) {
            precheckControllersRef.current.delete(attachment.id)
          }
        })
    })
  }, [attachments, imageFiles, captureSources, precheckEnabled, onIntegrityBlockingChange, retryAttempt])

  useEffect(() => {
    if (!dialogPhotoId) return
    dialogRef.current?.focus()
    const handleDialogEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDialogPhotoId(null)
    }
    document.addEventListener('keydown', handleDialogEscape)
    return () => document.removeEventListener('keydown', handleDialogEscape)
  }, [dialogPhotoId])

  useEffect(
    () => () => {
      for (const [id, controller] of precheckControllersRef.current) {
        controller.abort()
        delete precheckStatesRef.current[id]
      }
      precheckControllersRef.current.clear()
      digests.current.clear()
      duplicates.current.clear()
    },
    [],
  )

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
    nextCaptureSources: EvidenceCaptureSource[],
    nextVideo: SelectedVideoEvidence | null,
  ) => {
    onChange({
      attachments: nextAttachments,
      imageFiles: nextImageFiles,
      captureSources: nextCaptureSources,
      video: nextVideo,
    })
  }

  const removePhotoAt = (index: number) => {
    const removed = attachments[index]
    if (!removed) return
    precheckControllersRef.current.get(removed.id)?.abort()
    precheckControllersRef.current.delete(removed.id)
    updatePrecheckState(removed.id, null)
    const nextAttachments = attachments.filter((_, itemIndex) => itemIndex !== index)
    if (precheckEnabled) {
      onIntegrityBlockingChange?.(
        nextAttachments.some(
          (item) => precheckStatesRef.current[item.id]?.status !== 'verified_camera',
        ),
      )
    }
    setDialogPhotoId(null)
    setError(null)
    syncNext(
      nextAttachments,
      imageFiles.filter((_, itemIndex) => itemIndex !== index),
      captureSources.filter((_, itemIndex) => itemIndex !== index),
      video,
    )
  }

  const handlePhotoFiles = async (
    files: File[],
    captureSource: EvidenceCaptureSource = 'gallery_upload',
  ) => {
    setError(null)
    const slots = Math.max(0, MAX_IMAGE_ATTACHMENTS - attachments.length)
    const tooMany = files.length > slots
    const filesToProcess = files.slice(0, slots)
    if (filesToProcess.length === 0) {
      if (tooMany) setError(copy.tooManyPhotosError)
      return
    }

    if (precheckEnabled) onIntegrityBlockingChange?.(true)
    setProcessing(true)
    const addedAtts: GrievanceAttachment[] = []
    const addedFiles: File[] = []
    let processingError: string | null = null
    try {
      for (const file of filesToProcess) {
        try {
          const att = await processSelectedPhoto(file)
          addedAtts.push(att)
          addedFiles.push(file)
        } catch (caught: unknown) {
          processingError ??= getPhotoError(caught, copy)
        }
      }
      if (addedAtts.length > 0) {
        syncNext(
          [...attachments, ...addedAtts],
          [...imageFiles, ...addedFiles],
          [...captureSources, ...addedFiles.map(() => captureSource)],
          video,
        )
      } else if (precheckEnabled) {
        onIntegrityBlockingChange?.(
          Object.values(precheckStatesRef.current).some((item) => item.status !== 'verified_camera'),
        )
      }
    } finally {
      setProcessing(false)
    }
    setError(tooMany ? copy.tooManyPhotosError : processingError)
  }

  const handleReplacePhoto = async (file: File | undefined) => {
    if (!file || replaceIndex === null) return
    if (precheckEnabled) onIntegrityBlockingChange?.(true)
    setError(null)
    setProcessing(true)
    let replaced = false
    try {
      const att = await processSelectedPhoto(file)
      const nextAtts = attachments.map((item, idx) => (idx === replaceIndex ? att : item))
      const nextFiles = imageFiles.map((item, idx) => (idx === replaceIndex ? file : item))
      const nextSources = captureSources.map((item, idx) =>
        idx === replaceIndex ? 'gallery_upload' : item,
      )
      const replacedId = attachments[replaceIndex]?.id
      if (replacedId) {
        digests.current.delete(replacedId)
        duplicates.current.delete(replacedId)
        for (const [id, original] of duplicates.current) {
          if (original === replacedId) {
            duplicates.current.delete(id)
            digests.current.delete(id)
            updatePrecheckState(id, null)
          }
        }
        precheckControllersRef.current.get(replacedId)?.abort()
        precheckControllersRef.current.delete(replacedId)
        updatePrecheckState(replacedId, null)
      }
      syncNext(nextAtts, nextFiles, nextSources, video)
      replaced = true
    } catch (caught: unknown) {
      setError(getPhotoError(caught, copy))
    } finally {
      setReplaceIndex(null)
      setProcessing(false)
      if (!replaced && precheckEnabled) {
        onIntegrityBlockingChange?.(
          Object.values(precheckStatesRef.current).some((item) => item.status !== 'verified_camera'),
        )
      }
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
      syncNext(attachments, imageFiles, captureSources, preparedVideo)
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

  const handlePhotoInputChange = (
    event: ChangeEvent<HTMLInputElement>,
    captureSource: EvidenceCaptureSource,
  ) => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setPhotoMenuOpen(false)
    void handlePhotoFiles(files, captureSource)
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
                  Take Live Photo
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
        {Object.values(precheckStates).some((item) => item.status === 'checking') && (
          <span className="type-body-xs text-[var(--color-muted)]" role="status">
            Checking photo integrity...
          </span>
        )}
      </div>

      <p className="m-0 type-body-xs text-[var(--color-muted)]">
        {copy.photoAgeGuidance}
      </p>

      {/* Hidden inputs supporting desktop pickers & mobile camera/video capture */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={copy.cameraLabel}
        className="sr-only"
        onChange={(event) => handlePhotoInputChange(event, 'live_camera')}
      />
      <input
        ref={photosInputRef}
        type="file"
        accept="image/*"
        multiple
        aria-label={copy.photosLabel}
        className="sr-only"
        onChange={(event) => handlePhotoInputChange(event, 'gallery_upload')}
      />
      <input
        ref={replacePhotoInputRef}
        type="file"
        accept="image/*"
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
                    removePhotoAt(idx)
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
              {(() => {
                const state = precheckStates[attachment.id]
                if (!state || state.status === 'checking') return null
                if (state.status === 'verified_camera' && state.is_real_camera) {
                  return (
                    <div className="flex flex-col gap-1 text-[13px] leading-5 text-[var(--color-ink)]">
                      <span className="font-semibold">Verified Camera Photo</span>
                      <EvidenceTimes captured={state.captured_at} uploaded={state.uploaded_at} />
                    </div>
                  )
                }
                return (
                  <button
                    type="button"
                    onClick={() => setDialogPhotoId(attachment.id)}
                    className="rounded border border-red-600 bg-red-50 px-1.5 py-0.5 type-body-xs font-medium text-red-800 text-left"
                    aria-label={`Not a Verified Camera Photo for ${attachment.filename}`}
                  >
                    Not a Verified Camera Photo
                  </button>
                )
              })()}
            </li>
          ))}
        </ul>
      )}

      {dialogPhotoId && (() => {
        const dialogAttachment = attachments.find((item) => item.id === dialogPhotoId)
        const result = precheckStates[dialogPhotoId]
        if (!dialogAttachment || !result || result.status === 'checking' || result.status === 'verified_camera') {
          return null
        }
        const photoIndex = attachments.findIndex((item) => item.id === dialogPhotoId)
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="photo-integrity-dialog-title"
              aria-describedby="photo-integrity-dialog-summary"
              tabIndex={-1}
              className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-5 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="photo-integrity-dialog-title" className="m-0 type-heading-sm text-[var(--color-ink)]">
                  Not a Verified Camera Photo
                </h2>
                <button
                  type="button"
                  aria-label="Close evidence integrity dialog"
                  onClick={() => setDialogPhotoId(null)}
                  className="rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface)]"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <p id="photo-integrity-dialog-summary" className="m-0 type-body-sm text-[var(--color-body)]">
                This image could not be verified as a fresh camera photo.
              </p>
              <div className="flex flex-col gap-1 rounded-md border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3 py-2 type-body-xs text-[var(--color-body)]">
                <EvidenceTimes captured={result.captured_at} uploaded={result.uploaded_at} />
              </div>
              {result.reasons.length > 0 && (
                <ul aria-label="Photo integrity reasons" className="m-0 flex list-disc flex-col gap-1 pl-5 type-body-xs text-red-800">
                  {result.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                {result.reasons.some(reason => reason.startsWith('Unable to verify this photo')) &&
                  <button type="button" className="underline" onClick={() => {
                    setDialogPhotoId(null)
                    digests.current.delete(dialogPhotoId)
                    updatePrecheckState(dialogPhotoId, null)
                    setRetryAttempt(n => n + 1)
                  }}>Retry</button>}
                <button
                  type="button"
                  onClick={() => {
                    setDialogPhotoId(null)
                    setReplaceIndex(photoIndex)
                    replacePhotoInputRef.current?.click()
                  }}
                  className="rounded border border-[var(--color-hairline)] px-3 py-2 type-body-sm text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
                >
                  Replace Photo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removePhotoAt(photoIndex)
                  }}
                  className="rounded bg-[var(--color-primary)] px-3 py-2 type-body-sm font-medium text-white"
                >
                  Remove Photo
                </button>
              </div>
            </div>
          </div>
        )
      })()}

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
                  syncNext(attachments, imageFiles, captureSources, null)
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
