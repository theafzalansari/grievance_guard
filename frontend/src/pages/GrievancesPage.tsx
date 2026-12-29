import { ThemedSelect } from '../components/ThemedSelect'
import { AlertCircle, ChevronLeft, ChevronRight, Eye, Inbox, RefreshCw } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Modal, PriorityBadge, StatusBadge } from '../components'
import { AIImageDetectionCard } from '../components/AIImageDetectionCard'
import { EvidenceUploadInput } from '../components/EvidenceUploadInput'
import { EvidenceViewerSection } from '../components/EvidenceViewerSection'
import { GlassBoxCaseCard } from '../components/GlassBoxCaseCard'
import { ResolutionEvidenceSection } from '../components/ResolutionEvidenceSection'
import { GrievanceAssignmentPanel } from '../components/GrievanceAssignmentPanel'
import { useLanguage } from '../contexts/LanguageContext'
import type { UiLanguage } from '../i18n/translations'
import { formatLocaleDateTime } from '../i18n/formatters'
import { useGrievances } from '../hooks/useGrievances'
import {
  fetchGrievanceById,
  proposeGrievanceResolution,
  proposeGrievanceResolutionWithEvidence,
  updateGrievanceStatus,
  type Grievance,
  type GrievanceAttachment,
  type GrievanceLanguage,
  type GrievanceStatus,
} from '../services/grievanceService'
import type { SelectedVideoEvidence } from '../services/evidenceMedia'
import { fetchHealthStatus } from '../services/healthService'

function toGrievanceLanguage(uiLang: UiLanguage): GrievanceLanguage {
  if (uiLang === 'hi') return 'Hindi'
  if (uiLang === 'mr') return 'Marathi'
  return 'English'
}

const ALLOWED_TRANSITIONS: Record<GrievanceStatus, readonly GrievanceStatus[]> = {
  submitted: ['triaged', 'in_review', 'escalated'],
  triaged: ['in_review', 'escalated', 'resolved'],
  in_review: ['escalated', 'resolved'],
  escalated: ['in_review', 'resolved'],
  pending_citizen_confirmation: [],
  reopened: ['in_review', 'escalated'],
  resolved: ['closed', 'in_review'],
  closed: [],
}

const LANGUAGES: readonly (GrievanceLanguage | '')[] = ['', 'Marathi', 'Hindi', 'English']
const STATUSES: readonly (GrievanceStatus | '')[] = [
  '',
  'submitted',
  'triaged',
  'in_review',
  'escalated',
  'pending_citizen_confirmation',
  'reopened',
  'resolved',
  'closed',
]
const PRIORITIES = ['', 'low', 'medium', 'high', 'critical'] as const

export function GrievancesPage() {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const grievances = useGrievances({ page: 1, page_size: 10 })
  const [searchInput, setSearchInput] = useState('')

  const [selectedDetail, setSelectedDetail] = useState<Grievance | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [statusUpdating, setStatusUpdating] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [resolutionRemarks, setResolutionRemarks] = useState('')
  const [afterAttachments, setAfterAttachments] = useState<GrievanceAttachment[]>([])
  const [afterImageFiles, setAfterImageFiles] = useState<File[]>([])
  const [afterVideo, setAfterVideo] = useState<SelectedVideoEvidence | null>(null)
  const [evidenceStorageEnabled, setEvidenceStorageEnabled] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchHealthStatus(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setEvidenceStorageEnabled(Boolean(res?.evidence_storage_enabled))
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      if ((grievances.filters.search ?? '') !== searchInput) {
        grievances.updateFilters({ search: searchInput })
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput, grievances])

  const handleViewDetail = async (grievanceId: string) => {
    setDetailLoading(true)
    setDetailError(null)
    setStatusMessage(null)
    setResolutionRemarks('')
    setAfterAttachments([])
    setAfterImageFiles([])
    setAfterVideo(null)
    setUploadProgress(null)
    try {
      const detail = await fetchGrievanceById(grievanceId)
      setSelectedDetail(detail)
    } catch (err: unknown) {
      setDetailError(err instanceof Error ? err.message : 'Unable to load grievance details')
    } finally {
      setDetailLoading(false)
    }
  }

  const handleProposeResolution = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedDetail || statusUpdating) return
    const trimmed = resolutionRemarks.trim()
    if (trimmed.length < 5) {
      setDetailError('Please enter resolution remarks (at least 5 characters).')
      return
    }
    setStatusUpdating(true)
    setDetailError(null)
    setStatusMessage(null)
    setUploadProgress(null)
    try {
      const useMultipart =
        afterVideo !== null || (evidenceStorageEnabled && afterImageFiles.length > 0)
      const updated = useMultipart
        ? await proposeGrievanceResolutionWithEvidence(
            selectedDetail.grievance_id,
            {
              resolution_remarks: trimmed,
              images: afterImageFiles,
              video: afterVideo?.file ?? null,
            },
            { onProgress: (pct) => setUploadProgress(pct) },
          )
        : await proposeGrievanceResolution(selectedDetail.grievance_id, {
            resolution_remarks: trimmed,
            ...(afterAttachments.length > 0 ? { attachments: afterAttachments } : {}),
          })
      setSelectedDetail(updated)
      setResolutionRemarks('')
      setAfterAttachments([])
      setAfterImageFiles([])
      if (afterVideo?.previewUrl) {
        try {
          URL.revokeObjectURL(afterVideo.previewUrl)
        } catch {
          // Ignore
        }
      }
      setAfterVideo(null)
      setStatusMessage(t('resolution.proposeSuccess'))
      grievances.refresh()
    } catch (err: unknown) {
      setDetailError(err instanceof Error ? err.message : 'Unable to propose resolution')
    } finally {
      setStatusUpdating(false)
      setUploadProgress(null)
    }
  }

  const handleStatusTransition = async (grievanceId: string, nextStatus: GrievanceStatus) => {
    setStatusUpdating(true)
    setDetailError(null)
    setStatusMessage(null)
    try {
      const updated = await updateGrievanceStatus(grievanceId, nextStatus)
      setSelectedDetail(updated)
      setStatusMessage(`Status updated to ${updated.status}.`)
      grievances.refresh()
    } catch (err: unknown) {
      setDetailError(err instanceof Error ? err.message : 'Unable to update grievance status')
    } finally {
      setStatusUpdating(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Filter & Action Toolbar */}
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 flex-1">
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Search ID
              </span>
              <input
                type="text"
                placeholder="e.g. GG-2026-"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Language
              </span>
              <ThemedSelect
                value={grievances.filters.language ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    language: e.target.value as GrievanceLanguage | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang || 'all'} value={lang}>
                    {lang || 'All Languages'}
                  </option>
                ))}
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Status
              </span>
              <ThemedSelect
                value={grievances.filters.status ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    status: e.target.value as GrievanceStatus | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                {STATUSES.map((st) => (
                  <option key={st || 'all'} value={st}>
                    {st ? st.replace('_', ' ') : 'All Statuses'}
                  </option>
                ))}
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Priority
              </span>
              <ThemedSelect
                value={grievances.filters.priority ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    priority: e.target.value as 'low' | 'medium' | 'high' | 'critical' | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                {PRIORITIES.map((p) => (
                  <option
                    key={p || 'all'}
                    value={p}
                    data-dot-color={p === 'critical' ? '#dc2626' : p === 'high' ? '#ea580c' : p === 'medium' ? '#d97706' : p === 'low' ? '#059669' : undefined}
                  >
                    {p ? p.toUpperCase() : 'All Priorities'}
                  </option>
                ))}
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Category
              </span>
              <input
                type="text"
                placeholder="Filter category"
                value={grievances.filters.category ?? ''}
                onChange={(e) => grievances.updateFilters({ category: e.target.value })}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Taluka
              </span>
              <input
                type="text"
                placeholder={t('predictive.talukaFilterPlaceholder')}
                value={grievances.filters.taluka ?? ''}
                onChange={(e) => grievances.updateFilters({ taluka: e.target.value })}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                {t('predictive.slaRisk')}
              </span>
              <ThemedSelect
                aria-label="Filter SLA Risk"
                value={grievances.filters.sla_risk ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    sla_risk: e.target.value as 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="">{t('predictive.riskFilterAll')}</option>
                <option value="ON_TRACK">{t('predictive.riskOnTrack')}</option>
                <option value="AT_RISK">{t('predictive.riskAtRisk')}</option>
                <option value="BREACHED">{t('predictive.riskBreached')}</option>
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Sort Queue
              </span>
              <ThemedSelect
                aria-label="Sort Queue"
                value={grievances.filters.sort_by ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    sort_by: e.target.value as 'created_at' | 'priority_score' | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="">{t('priority.sortNewest')}</option>
                <option value="priority_score">{t('priority.sortHighest')}</option>
              </ThemedSelect>
            </label>
          </div>

          <div className="shrink-0">
            <Button variant="secondary" onClick={grievances.refresh}>
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {/* Results Container */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <h2 className="type-heading-sm">Grievances Ledger</h2>
          {grievances.state === 'ready' && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {grievances.data.total} {grievances.data.total === 1 ? 'record' : 'records'}
            </span>
          )}
        </div>

        {/* Loading State */}
        {grievances.state === 'loading' && (
          <div className="px-6 py-8 flex flex-col gap-3" aria-label="Loading grievances">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-10 w-full animate-pulse rounded bg-[var(--color-surface)]" />
            ))}
          </div>
        )}

        {/* Error State */}
        {grievances.state === 'error' && (
          <div className="px-6 py-12 text-center">
            <AlertCircle
              size={28}
              strokeWidth={1.5}
              aria-hidden="true"
              className="mx-auto mb-3"
              style={{ color: 'var(--color-muted)' }}
            />
            <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              Unable to load grievances
            </p>
            <p
              className="type-body-sm m-0 mt-2 mx-auto"
              style={{ color: 'var(--color-muted)', maxWidth: '440px' }}
            >
              {grievances.error}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button variant="primary" onClick={grievances.refresh}>
                Retry
              </Button>
              <Button variant="secondary" onClick={() => navigate('/app/settings')}>
                Check System Health
              </Button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {grievances.state === 'ready' && grievances.data.items.length === 0 && (
          <div className="px-6 py-12 text-center">
            <Inbox
              size={28}
              strokeWidth={1.5}
              aria-hidden="true"
              className="mx-auto mb-3"
              style={{ color: 'var(--color-faint)' }}
            />
            <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              No grievances found
            </p>
            <p
              className="type-body-sm m-0 mt-2 mx-auto"
              style={{ color: 'var(--color-muted)', maxWidth: '440px' }}
            >
              The MongoDB grievances collection currently contains no matching records.
            </p>
          </div>
        )}

        {/* Data Table */}
        {grievances.state === 'ready' && grievances.data.items.length > 0 && (
          <>
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-left">
                <thead>
                  <tr
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderBottom: '1px solid var(--color-hairline)',
                    }}
                  >
                    <th className="type-body-xs px-5 py-3 w-[150px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Grievance ID
                    </th>
                    <th className="type-body-xs px-4 py-3 min-w-[220px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Title & Location
                    </th>
                    <th className="type-body-xs px-4 py-3 hidden md:table-cell w-[150px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Category
                    </th>
                    <th className="type-body-xs px-4 py-3 hidden lg:table-cell w-[160px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Department
                    </th>
                    <th className="type-body-xs px-4 py-3 w-[100px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Priority
                    </th>
                    <th className="type-body-xs px-4 py-3 w-[170px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Status
                    </th>
                    <th
                      className="type-body-xs px-5 py-3 text-right sticky right-0 z-10 w-[100px]"
                      style={{
                        color: 'var(--color-muted)',
                        fontWeight: 600,
                        backgroundColor: 'var(--color-surface)',
                      }}
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grievances.data.items.map((item) => {
                    const locationLabel = [
                      item.location.village_or_city,
                      item.location.taluka,
                      item.location.district,
                    ]
                      .filter(Boolean)
                      .join(', ')
                    return (
                      <tr
                        key={item.grievance_id}
                        className="transition-colors hover:bg-[var(--color-surface-soft)]"
                        style={{ borderBottom: '1px solid var(--color-hairline)' }}
                      >
                        <td className="px-5 py-3.5 align-middle whitespace-nowrap">
                          <p className="type-body-sm m-0 font-mono" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {item.grievance_id}
                          </p>
                          <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                            {item.language}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-middle max-w-[260px]">
                          <p
                            className="type-body-sm m-0 truncate"
                            style={{ color: 'var(--color-ink)', fontWeight: 500 }}
                            title={item.title}
                          >
                            {item.title}
                          </p>
                          <p
                            className="type-body-xs m-0 mt-0.5 truncate"
                            style={{ color: 'var(--color-muted)' }}
                            title={locationLabel}
                          >
                            {locationLabel || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-middle hidden md:table-cell max-w-[160px]">
                          <span className="block type-body-sm truncate" style={{ color: 'var(--color-body)' }} title={item.category}>
                            {item.category}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 align-middle hidden lg:table-cell max-w-[170px]">
                          <span
                            className="block type-body-sm truncate"
                            style={{ color: 'var(--color-muted)' }}
                            title={item.assigned_department || 'Unassigned'}
                          >
                            {item.assigned_department || 'Unassigned'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                          <PriorityBadge priority={(item.priority ?? 'medium').toUpperCase()} />
                        </td>
                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                          <StatusBadge status={item.status} />
                        </td>
                        <td
                          className="px-5 py-3.5 align-middle text-right whitespace-nowrap sticky right-0"
                          style={{ backgroundColor: 'var(--color-canvas)' }}
                        >
                          <button
                            type="button"
                            onClick={() => handleViewDetail(item.grievance_id)}
                            aria-label={`Inspect ${item.grievance_id}`}
                            className="inline-flex items-center gap-1 type-body-xs px-3 py-1.5 cursor-pointer transition-colors hover:bg-[var(--color-surface)]"
                            style={{
                              borderRadius: 'var(--radius-full)',
                              backgroundColor: 'var(--color-surface)',
                              border: '1px solid var(--color-hairline)',
                              color: 'var(--color-ink)',
                              fontWeight: 600,
                            }}
                          >
                            <Eye size={13} strokeWidth={1.75} aria-hidden="true" />
                            View
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {(grievances.data.total_pages > 1 || grievances.data.total > 0) && (
              <div
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                style={{ backgroundColor: 'var(--color-surface)' }}
              >
                <div className="flex items-center gap-3">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    Page {grievances.data.page} of {Math.max(1, grievances.data.total_pages)} ({grievances.data.total} total)
                  </span>
                  <label className="inline-flex items-center gap-1.5 type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    <span>Rows:</span>
                    <select
                      aria-label="Rows per page"
                      value={grievances.filters.page_size ?? 15}
                      onChange={(e) => grievances.updateFilters({ page_size: Number(e.target.value), page: 1 })}
                      className="px-2 py-1 rounded border type-body-xs"
                      style={{
                        borderColor: 'var(--color-hairline)',
                        backgroundColor: 'var(--color-canvas)',
                        color: 'var(--color-ink)',
                      }}
                    >
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </label>
                </div>
                {grievances.data.total_pages > 1 && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      disabled={grievances.data.page <= 1}
                      onClick={() =>
                        grievances.updateFilters({ page: grievances.data.page - 1 })
                      }
                    >
                      <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={grievances.data.page >= grievances.data.total_pages}
                      onClick={() =>
                        grievances.updateFilters({ page: grievances.data.page + 1 })
                      }
                    >
                      Next
                      <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Detailed Record Modal Popup (GET /api/v1/grievances/{grievance_id}) */}
      <Modal
        open={Boolean(detailLoading || detailError || selectedDetail)}
        onClose={() => {
          setSelectedDetail(null)
          setDetailError(null)
          setStatusMessage(null)
        }}
        title={
          selectedDetail
            ? `Grievance Record · ${selectedDetail.grievance_id}`
            : 'Grievance Record'
        }
        subtitle={
          selectedDetail
            ? `Retrieved live via GET /api/v1/grievances/${selectedDetail.grievance_id}`
            : undefined
        }
      >
        <div aria-label="Grievance detail panel">
          {detailLoading && (
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              Loading full grievance record…
            </p>
          )}

          {detailError && (
            <p className="type-body-sm m-0 mb-3" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {detailError}
            </p>
          )}

          {selectedDetail && (
            <dl
              className="m-0 grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3"
            >
              {(selectedDetail.dispute_reason || (selectedDetail.reopened_count ?? 0) > 0) && (
                <div
                  className="sm:col-span-2 lg:col-span-3 p-3.5"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-primary)',
                    borderRadius: 'var(--radius-xs)',
                  }}
                >
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {t('resolution.disputeHighlight')} (Reopened {selectedDetail.reopened_count ?? 1}×)
                  </p>
                  {selectedDetail.dispute_reason && (
                    <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                      <strong>Reason:</strong> {selectedDetail.dispute_reason}
                    </p>
                  )}
                  {selectedDetail.dispute_explanation && (
                    <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-body)' }}>
                      {selectedDetail.dispute_explanation}
                    </p>
                  )}
                </div>
              )}
              {(selectedDetail.priority_explanation || selectedDetail.sla_prediction) && (
                <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {selectedDetail.priority_explanation && (
                    <div
                      className="p-3.5"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        borderRadius: 'var(--radius-xs)',
                      }}
                    >
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        {t('priority.scoreTitle')} {'\u00b7'} {selectedDetail.priority_explanation.priority_score}/125 <PriorityBadge priority={selectedDetail.priority_explanation.priority_band.toUpperCase()} />
                      </p>
                      <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                        {selectedDetail.priority_explanation.explanation_text}
                      </p>
                      <p className="type-body-xs m-0 mt-1.5" style={{ color: 'var(--color-muted)' }}>
                        {t('priority.severity')}: {selectedDetail.priority_explanation.severity_score}/5 · {t('priority.urgency')}: {selectedDetail.priority_explanation.urgency_score}/5 · {t('priority.affectedPopulation')}: {selectedDetail.priority_explanation.affected_population_score}/5
                      </p>
                    </div>
                  )}
                  {selectedDetail.sla_prediction && (
                    <div
                      className="p-3.5"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        borderRadius: 'var(--radius-xs)',
                      }}
                    >
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                        {t('predictive.slaRisk')}: {selectedDetail.sla_prediction.risk_classification}
                        {selectedDetail.sla_prediction.prediction_confidence
                          ? ` (${selectedDetail.sla_prediction.prediction_confidence.toUpperCase()})`
                          : ''}
                      </p>
                      {selectedDetail.sla_prediction.risk_explanation && (
                        <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                          {selectedDetail.sla_prediction.risk_explanation}
                        </p>
                      )}
                      <p className="type-body-xs m-0 mt-1.5" style={{ color: 'var(--color-muted)' }}>
                        {selectedDetail.sla_prediction.predicted_completion_date
                          ? `${t('predictive.predictedCompletion')}: ${new Date(selectedDetail.sla_prediction.predicted_completion_date).toLocaleDateString()}`
                          : ''}
                        {selectedDetail.latest_sla_alert_at
                          ? ` · ${t('predictive.latestAlert')}: ${new Date(selectedDetail.latest_sla_alert_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                  )}
                </div>
              )}
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Title
                </dt>
                <dd className="type-body-md m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedDetail.title}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Description
                </dt>
                <dd className="type-body-sm m-0 mt-1 whitespace-pre-wrap" style={{ color: 'var(--color-body)' }}>
                  {selectedDetail.description}
                </dd>
              </div>
              {selectedDetail.attachments && selectedDetail.attachments.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    Evidence Photos
                  </dt>
                  <dd className="m-0 mt-2 flex flex-wrap gap-2">
                    {selectedDetail.attachments.map((attachment) => (
                      <img
                        key={attachment.id}
                        src={`data:${attachment.mime_type};base64,${attachment.data_base64}`}
                        alt={attachment.filename}
                        loading="lazy"
                        className="h-20 w-20 rounded border border-[var(--color-hairline)] object-cover"
                      />
                    ))}
                  </dd>
                </div>
              )}
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Category & Subcategory
                </dt>
                <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.category}
                  {selectedDetail.subcategory ? ` — ${selectedDetail.subcategory}` : ''}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Department
                </dt>
                <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.assigned_department || 'Unassigned'}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Policy Safeguards
                </dt>
                <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.is_sensitive ? 'Sensitive · ' : 'Standard · '}
                  {selectedDetail.identity_hiding_required ? 'Identity Protected' : 'Standard Privacy'}
                </dd>
              </div>
              {selectedDetail.potential_duplicates && selectedDetail.potential_duplicates.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    Advisory Duplicate Candidates ({selectedDetail.potential_duplicates.length})
                  </dt>
                  <dd className="m-0 mt-1.5 flex flex-wrap gap-2">
                    {selectedDetail.potential_duplicates.map((dup) => (
                      <span
                        key={`${dup.source}-${dup.grievance_id}`}
                        className="type-body-xs px-2.5 py-1"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                          borderRadius: 'var(--radius-full)',
                          color: 'var(--color-ink)',
                        }}
                      >
                        {dup.grievance_id} ({Math.round(dup.similarity_score * 100)}% match)
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              <GrievanceAssignmentPanel
                grievance={selectedDetail}
                onAssigned={(updated) => {
                  setSelectedDetail(updated)
                  grievances.refresh()
                }}
              />
              <GlassBoxCaseCard grievanceId={selectedDetail.grievance_id} scope="officer" />
              {selectedDetail.resolution_note && (
                <div
                  className="sm:col-span-2 lg:col-span-3 p-3"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                  }}
                >
                  <dt className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    {t('resolution.remarksLabel')} ({selectedDetail.citizen_confirmation_status ?? 'recorded'})
                  </dt>
                  <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                    {selectedDetail.resolution_note}
                  </dd>
                  {selectedDetail.resolution_proposed_at && (
                    <dd className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                      {formatLocaleDateTime(selectedDetail.resolution_proposed_at, language)}
                    </dd>
                  )}
                </div>
              )}

              {selectedDetail.resolution_history && selectedDetail.resolution_history.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="type-body-xs mb-1.5" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    {t('resolution.historyTitle')} ({selectedDetail.resolution_history.length})
                  </dt>
                  <dd className="m-0 flex flex-col gap-2">
                    {selectedDetail.resolution_history.map((attempt) => (
                      <div
                        key={attempt.attempt_number}
                        className="p-2.5 type-body-xs"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                          borderRadius: 'var(--radius-xs)',
                        }}
                      >
                        <strong>#{attempt.attempt_number} · {attempt.outcome}</strong> — {attempt.remarks}
                        {attempt.citizen_feedback && (
                          <p className="m-0 mt-1" style={{ color: 'var(--color-primary)' }}>
                            Citizen feedback: {attempt.citizen_feedback}
                          </p>
                        )}
                      </div>
                    ))}
                  </dd>
                </div>
              )}

              {(Boolean(selectedDetail.resolution_attachments?.length) ||
                Boolean(selectedDetail.resolution_image_check) ||
                selectedDetail.status === 'pending_citizen_confirmation') && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <ResolutionEvidenceSection
                    beforeAttachments={selectedDetail.attachments}
                    afterAttachments={selectedDetail.resolution_attachments}
                    imageCheck={selectedDetail.resolution_image_check}
                    showMissingCheckNotice={selectedDetail.status === 'pending_citizen_confirmation'}
                  />
                </div>
              )}

              {(Boolean(selectedDetail.complaint_evidence?.length) ||
                Boolean(selectedDetail.resolution_evidence?.length)) && (
                <EvidenceViewerSection
                  grievanceId={selectedDetail.grievance_id}
                  scope="grievances"
                  complaintEvidence={selectedDetail.complaint_evidence}
                  resolutionEvidence={selectedDetail.resolution_evidence}
                />
              )}

              {(Boolean(selectedDetail.attachments?.length) ||
                Boolean(selectedDetail.resolution_attachments?.length) ||
                Boolean(selectedDetail.complaint_evidence?.some((e) => e.evidence_type === 'image')) ||
                Boolean(selectedDetail.resolution_evidence?.some((e) => e.evidence_type === 'image'))) && (
                <AIImageDetectionCard
                  grievanceId={selectedDetail.grievance_id}
                  hasComplaintImages={
                    Boolean(selectedDetail.attachments?.length) ||
                    Boolean(selectedDetail.complaint_evidence?.some((e) => e.evidence_type === 'image'))
                  }
                  hasResolutionImages={
                    Boolean(selectedDetail.resolution_attachments?.length) ||
                    Boolean(selectedDetail.resolution_evidence?.some((e) => e.evidence_type === 'image'))
                  }
                />
              )}

              {['triaged', 'in_review', 'escalated', 'reopened'].includes(selectedDetail.status) && (
                <form
                  onSubmit={handleProposeResolution}
                  className="sm:col-span-2 lg:col-span-3 p-3.5 flex flex-col gap-2.5"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                  }}
                >
                  <label className="flex flex-col gap-1.5">
                    <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {t('resolution.proposeTitle')}
                    </span>
                    <textarea
                      rows={2}
                      required
                      minLength={5}
                      value={resolutionRemarks}
                      onChange={(e) => setResolutionRemarks(e.target.value)}
                      placeholder={t('resolution.proposeRemarksPlaceholder')}
                      className="p-2.5 type-body-xs"
                      style={{
                        borderRadius: 'var(--radius-xs)',
                        border: '1px solid var(--color-hairline)',
                        backgroundColor: 'var(--color-canvas)',
                      }}
                    />
                  </label>

                  <div className="flex flex-col gap-1">
                    <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      {t('resolution.afterPhotosLabel')}
                    </span>
                    <div
                      style={{
                        borderRadius: 'var(--radius-xs)',
                        border: '1px solid var(--color-hairline)',
                        backgroundColor: 'var(--color-canvas)',
                      }}
                    >
                      <EvidenceUploadInput
                        attachments={afterAttachments}
                        imageFiles={afterImageFiles}
                        video={afterVideo}
                        language={toGrievanceLanguage(language)}
                        photoButtonLabel={t('resolution.addAfterPhotoBtn')}
                        uploadProgress={uploadProgress}
                        disabled={statusUpdating}
                        onChange={({ attachments: nextAtts, imageFiles: nextFiles, video: nextVid }) => {
                          setAfterAttachments(nextAtts)
                          setAfterImageFiles(nextFiles)
                          setAfterVideo(nextVid)
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <Button type="submit" variant="primary" disabled={statusUpdating}>
                      <span>{t('resolution.proposeBtn')}</span>
                    </Button>
                  </div>
                </form>
              )}

              <div className="sm:col-span-2 lg:col-span-3 pt-3" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                <dt className="type-body-xs mb-2" style={{ color: 'var(--color-muted)' }}>
                  Officer Status Action (Current: <strong>{selectedDetail.status}</strong>)
                </dt>
                <dd className="m-0 flex flex-wrap items-center gap-2">
                  {ALLOWED_TRANSITIONS[selectedDetail.status].length === 0 ? (
                    <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      {selectedDetail.status === 'pending_citizen_confirmation'
                        ? 'Awaiting citizen confirmation or dispute.'
                        : 'No further status transitions permitted for closed grievances.'}
                    </span>
                  ) : (
                    ALLOWED_TRANSITIONS[selectedDetail.status].map((nextStatus) => (
                      <Button
                        key={nextStatus}
                        variant={nextStatus === 'resolved' ? 'primary' : 'secondary'}
                        disabled={statusUpdating}
                        onClick={() => handleStatusTransition(selectedDetail.grievance_id, nextStatus)}
                      >
                        Mark {nextStatus.replace('_', ' ')}
                      </Button>
                    ))
                  )}
                  {statusMessage && (
                    <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      {statusMessage}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </Modal>
    </div>
  )
}
