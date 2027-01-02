import { StatusBadge } from './StatusBadge'
import { ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import {
  fetchGrievanceImageDetection,
  type AIImageDetectionItem,
  type AIImageDetectionResponse,
} from '../services/grievanceService'

interface AIImageDetectionCardProps {
  grievanceId: string
  hasComplaintImages?: boolean
  hasResolutionImages?: boolean
}

function getVerdictLabel(
  item: AIImageDetectionItem,
  t: (key: Parameters<ReturnType<typeof useLanguage>['t']>[0]) => string,
): string {
  if (item.status !== 'completed') {
    return t('imageDetection.verdictUnavailable')
  }
  if (item.verdict === 'suspicious') {
    return t('imageDetection.verdictSuspicious')
  }
  if (item.verdict === 'no_strong_signals') {
    return t('imageDetection.verdictNoStrongSignals')
  }
  return t('imageDetection.verdictUncertain')
}

function DetectionItemList({
  title,
  items,
  emptyText,
}: {
  title: string
  items: AIImageDetectionItem[]
  emptyText: string
}) {
  const { t } = useLanguage()

  return (
    <div className="flex flex-col gap-2">
      <h4 className="type-body-xs m-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
        {title}
      </h4>
      {items.length === 0 ? (
        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
          {emptyText}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item) => {
            const label = getVerdictLabel(item, t)
            return (
              <li
                key={`${item.source}-${item.attachment_id}-${item.image_hash ?? item.filename}`}
                className="flex flex-col gap-2 border-t border-[var(--color-hairline)] pt-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                    {item.filename}
                  </span>
                  <StatusBadge
                    status={item.status === 'completed' ? item.verdict : 'unavailable'}
                    label={label}
                    className="whitespace-normal!"
                  />
                </div>
                <p className="type-body-xs m-0" style={{ color: 'var(--color-body)' }}>
                  {item.reasoning}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function AIImageDetectionCard({
  grievanceId,
  hasComplaintImages = false,
  hasResolutionImages = false,
}: AIImageDetectionCardProps) {
  const { t } = useLanguage()
  const [report, setReport] = useState<AIImageDetectionResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)

  const hasAnyImages = hasComplaintImages || hasResolutionImages

  useEffect(() => {
    if (!hasAnyImages) {
      setReport(null)
      setLoading(false)
      setFailed(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setReport(null)
    setFailed(false)
    Promise.resolve(fetchGrievanceImageDetection?.(grievanceId, controller.signal))
      .then((res) => {
        if (!controller.signal.aborted && res) {
          if (!Array.isArray(res.complaint_images) || !Array.isArray(res.resolution_images)) {
            setFailed(true)
            return
          }
          setReport(res)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [grievanceId, hasAnyImages, hasComplaintImages, hasResolutionImages, attempt])

  if (!hasAnyImages) {
    return null
  }

  return (
    <div
      aria-label={t('imageDetection.title')}
      className="sm:col-span-2 lg:col-span-3 p-4 flex flex-col gap-3"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline)',
        borderRadius: '0.875rem',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            style={{ color: 'var(--color-primary)', flexShrink: 0 }}
          />
          <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
            {t('imageDetection.title')}
          </span>
        </div>
        <StatusBadge status="neutral" label={t('portal.advisory')} showIcon={false} />
      </div>
      <div className="gg-advisory flex flex-col gap-3">
        <span className="type-body-xs">
          {report?.disclaimer
            ? report.disclaimer.endsWith('.')
              ? report.disclaimer
              : `${report.disclaimer}.`
            : t('imageDetection.disclaimer')}
        </span>

        {loading ? (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
            {t('imageDetection.loading')}
          </p>
        ) : failed || !report ? (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
            {t('imageDetection.verdictUnavailable')}
            <button type="button" className="ml-2 underline" onClick={() => setAttempt(n => n + 1)}>Retry</button>
          </p>
        ) : (
          <>
            {report.screening_skipped_for_privacy && (
              <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {t('imageDetection.privacySkipped')}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <DetectionItemList
                title={t('imageDetection.complaintSection')}
                items={report.complaint_images}
                emptyText={t('imageDetection.noImages')}
              />
              <DetectionItemList
                title={t('imageDetection.resolutionSection')}
                items={report.resolution_images}
                emptyText={t('imageDetection.noImages')}
              />
            </div>
            {report.metadata_provenance_note && (
              <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                {report.metadata_provenance_note}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
