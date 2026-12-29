import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import {
  fetchGrievanceEvidenceUrls,
  type EvidenceMediaItem,
  type EvidenceSignedUrlItem,
} from '../services/grievanceService'

interface EvidenceViewerSectionProps {
  grievanceId: string
  scope: 'grievances' | 'citizen' | 'department'
  complaintEvidence?: EvidenceMediaItem[]
  resolutionEvidence?: EvidenceMediaItem[]
  title?: string
}

export function EvidenceViewerSection({
  grievanceId,
  scope,
  complaintEvidence = [],
  resolutionEvidence = [],
  title,
}: EvidenceViewerSectionProps) {
  const { t } = useLanguage()
  const [urls, setUrls] = useState<EvidenceSignedUrlItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const hasCloudEvidence = complaintEvidence.length > 0 || resolutionEvidence.length > 0

  const loadUrls = useCallback(
    (signal?: AbortSignal) => {
      if (!hasCloudEvidence) {
        setUrls([])
        setError(null)
        return
      }
      setLoading(true)
      setError(null)
      Promise.resolve(fetchGrievanceEvidenceUrls?.(grievanceId, scope, signal))
        .then((res) => {
          if (!signal?.aborted && res) {
            setUrls(res.items ?? [])
          }
        })
        .catch(() => {
          if (!signal?.aborted) {
            setError(t('evidence.urlsUnavailable'))
          }
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false)
        })
    },
    [grievanceId, hasCloudEvidence, scope, t],
  )

  useEffect(() => {
    const controller = new AbortController()
    loadUrls(controller.signal)
    return () => controller.abort()
  }, [loadUrls, reloadTick])

  if (!hasCloudEvidence) {
    return null
  }

  const complaintItems = urls.filter((i) => i.source === 'complaint')
  const resolutionItems = urls.filter((i) => i.source === 'resolution')

  const renderGroup = (heading: string, items: EvidenceSignedUrlItem[]) => {
    if (items.length === 0) return null
    const photos = items.filter((i) => i.evidence_type === 'image')
    const videos = items.filter((i) => i.evidence_type === 'video')

    return (
      <div className="flex flex-col gap-2">
        <span className="type-body-xs font-semibold text-[var(--color-muted)]">{heading}</span>
        {photos.length > 0 && (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {photos.map((photo) => (
              <li
                key={photo.evidence_id}
                className="h-20 w-20 overflow-hidden rounded border border-[var(--color-hairline)]"
              >
                <img
                  src={photo.signed_url}
                  alt={photo.original_filename}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </li>
            ))}
          </ul>
        )}
        {videos.map((vid) => (
          <div
            key={vid.evidence_id}
            className="flex flex-col gap-1 rounded border border-[var(--color-hairline)] p-2"
            style={{ backgroundColor: 'var(--color-surface)' }}
          >
            <span className="type-body-xs text-[var(--color-ink)] font-medium">
              {vid.original_filename}
              {vid.duration_seconds ? ` (${vid.duration_seconds}s)` : ''}
            </span>
            <video
              controls
              preload="metadata"
              src={vid.signed_url}
              aria-label={vid.original_filename}
              className="max-h-56 w-full rounded bg-black"
            />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div
      className="sm:col-span-2 lg:col-span-3 flex flex-col gap-3 rounded border border-[var(--color-hairline)] p-3"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      {title && (
        <span className="type-body-xs font-semibold text-[var(--color-ink)]">{title}</span>
      )}
      {loading ? (
        <p className="m-0 type-body-xs text-[var(--color-muted)]">{t('evidence.loadingUrls')}</p>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 type-body-xs text-[var(--color-primary)]">{error}</p>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded border border-[var(--color-hairline)] px-2 py-1 type-body-xs text-[var(--color-ink)]"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>{t('common.retry')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {renderGroup(t('evidence.complaintMediaTitle'), complaintItems)}
          {renderGroup(t('evidence.resolutionMediaTitle'), resolutionItems)}
        </div>
      )}
    </div>
  )
}
