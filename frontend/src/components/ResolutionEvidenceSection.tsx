import { useLanguage } from '../contexts/LanguageContext'
import type { TranslationKey } from '../i18n/translations'
import type {
  GrievanceAttachment,
  ImageCheckLikelihood,
  ResolutionImageCheck,
} from '../services/grievanceService'

interface ResolutionEvidenceSectionProps {
  beforeAttachments?: GrievanceAttachment[]
  afterAttachments?: GrievanceAttachment[]
  imageCheck?: ResolutionImageCheck | null
  showMissingCheckNotice?: boolean
}

const LIKELIHOOD_KEY: Record<ImageCheckLikelihood, TranslationKey> = {
  high: 'resolution.likelihood.high',
  medium: 'resolution.likelihood.medium',
  low: 'resolution.likelihood.low',
  uncertain: 'resolution.likelihood.uncertain',
}

function PhotoThumbnailList({
  title,
  emptyLabel,
  photos,
}: {
  title: string
  emptyLabel: string
  photos: GrievanceAttachment[]
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
        {title}
      </span>
      {photos.length === 0 ? (
        <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
          {emptyLabel}
        </span>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {photos.map((photo) => (
            <li
              key={photo.id}
              className="overflow-hidden rounded-xl border border-[var(--color-hairline)]"
            >
              <img
                src={`data:${photo.mime_type};base64,${photo.data_base64}`}
                alt={photo.filename}
                className="h-36 w-full object-contain"
              />
              <div className="type-body-xs flex items-center gap-2 border-t border-[var(--color-hairline)] p-2">
                <span className="min-w-0 flex-1 truncate" title={photo.filename}>{photo.filename}</span>
                {photo.size_bytes != null && <span>{(photo.size_bytes / 1000).toFixed(1)} kB</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ResolutionEvidenceSection({
  beforeAttachments = [],
  afterAttachments = [],
  imageCheck,
  showMissingCheckNotice = false,
}: ResolutionEvidenceSectionProps) {
  const { t } = useLanguage()

  const hasPhotos = beforeAttachments.length > 0 || afterAttachments.length > 0
  const showCheckCard = Boolean(imageCheck) || showMissingCheckNotice

  if (!hasPhotos && !showCheckCard) {
    return null
  }

  return (
    <div className="flex flex-col gap-3">
      {hasPhotos && (
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 p-3"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '0.875rem',
          }}
        >
          <PhotoThumbnailList
            title={t('resolution.beforePhotosTitle')}
            emptyLabel={t('resolution.noPhotosProvided')}
            photos={beforeAttachments}
          />
          <PhotoThumbnailList
            title={t('resolution.afterPhotosTitle')}
            emptyLabel={t('resolution.noPhotosProvided')}
            photos={afterAttachments}
          />
        </div>
      )}

      {showCheckCard && (
        <div
          className="p-3 flex flex-col gap-2"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '0.875rem',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              {t('resolution.aiCheckTitle')}
            </span>
            <span
              className="type-body-xs px-2 py-0.5"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: '0.875rem',
                color: 'var(--color-muted)',
                fontWeight: 600,
              }}
            >
              {imageCheck?.disclaimer || t('resolution.aiDisclaimer')}
            </span>
          </div>

          {imageCheck?.status === 'completed' ? (
            <div className="gg-advisory flex flex-col gap-3 type-body-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <span>
                  <strong style={{ color: 'var(--color-muted)' }}>
                    {t('resolution.sameLocationLabel')}:{' '}
                  </strong>
                  <span style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                    {t(LIKELIHOOD_KEY[imageCheck.same_location_likelihood])}
                  </span>
                </span>
                <span>
                  <strong style={{ color: 'var(--color-muted)' }}>
                    {t('resolution.apparentFixLabel')}:{' '}
                  </strong>
                  <span style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                    {t(LIKELIHOOD_KEY[imageCheck.apparent_fix_likelihood])}
                  </span>
                </span>
              </div>
              <p className="m-0" style={{ color: 'var(--color-body)' }}>
                <strong style={{ color: 'var(--color-muted)' }}>
                  {t('resolution.aiReasoningLabel')}:{' '}
                </strong>
                {imageCheck.reasoning}
              </p>
            </div>
          ) : imageCheck?.status === 'skipped' ? (
            <p className="m-0 type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {imageCheck.reasoning || t('resolution.aiStatusSkipped')}
            </p>
          ) : imageCheck?.status === 'unavailable' ? (
            <p className="m-0 type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {t('resolution.aiStatusUnavailable')}
            </p>
          ) : (
            <p className="m-0 type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {t('resolution.aiStatusMissing')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
