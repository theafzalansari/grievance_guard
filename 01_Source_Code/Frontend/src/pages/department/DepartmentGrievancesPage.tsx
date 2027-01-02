import { IdentityBadge } from '../../components/IdentityProtection'
import { ThemedSelect } from '../../components/ThemedSelect'
import { Eye, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Card, Modal, PriorityBadge, StatusBadge } from '../../components'
import { EvidenceUploadInput } from '../../components/EvidenceUploadInput'
import { EvidenceViewerSection } from '../../components/EvidenceViewerSection'
import { TaskBoard } from '../../components/TaskBoard'
import { GlassBoxCaseCard } from '../../components/GlassBoxCaseCard'
import { ResolutionEvidenceSection } from '../../components/ResolutionEvidenceSection'
import { useLanguage } from '../../contexts/LanguageContext'
import type { UiLanguage } from '../../i18n/translations'
import type { UserProfile } from '../../services/authService'
import type {
  Grievance,
  GrievanceAttachment,
  GrievanceLanguage,
  GrievanceListResponse,
  GrievanceStatus,
} from '../../services/grievanceService'
import {
  fetchDepartmentGrievances,
  fetchDepartmentTeam,
  proposeDepartmentResolution,
  proposeDepartmentResolutionWithEvidence,
  updateDepartmentGrievance,
} from '../../services/roleWorkspaceService'
import type { SelectedVideoEvidence } from '../../services/evidenceMedia'
import { fetchHealthStatus } from '../../services/healthService'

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

export function DepartmentGrievancesPage() {
  const { language, t } = useLanguage()
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [slaRiskFilter, setSlaRiskFilter] = useState('')
  const [sortBy, setSortBy] = useState<'created_at' | 'priority_score' | ''>('priority_score')
  const [data, setData] = useState<GrievanceListResponse | null>(null)
  const [team, setTeam] = useState<UserProfile[]>([])
  const [teamFailed, setTeamFailed] = useState(false)
  const [tasksBlocked, setTasksBlocked] = useState(true)
  const [selected, setSelected] = useState<Grievance | null>(null)
  const [staffId, setStaffId] = useState('')
  const [progressNote, setProgressNote] = useState('')
  const [resolutionNote, setResolutionNote] = useState('')
  const [resolutionRemarks, setResolutionRemarks] = useState('')
  const [afterAttachments, setAfterAttachments] = useState<GrievanceAttachment[]>([])
  const [afterImageFiles, setAfterImageFiles] = useState<File[]>([])
  const [afterVideo, setAfterVideo] = useState<SelectedVideoEvidence | null>(null)
  const [evidenceStorageEnabled, setEvidenceStorageEnabled] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [proposalSuccess, setProposalSuccess] = useState<string | null>(null)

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
  const [proposing, setProposing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentTeam(controller.signal)
      .then((res) => { setTeam(res.members); setTeamFailed(false) })
      .catch(() => { if (!controller.signal.aborted) setTeamFailed(true) })
    return () => controller.abort()
  }, [refreshTick])

  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentGrievances(
      { search, status: statusFilter, sla_risk: slaRiskFilter, sort_by: sortBy, page: 1, page_size: 20 },
      controller.signal,
    )
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department grievances')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [search, statusFilter, slaRiskFilter, sortBy, refreshTick])

  const openModal = (item: Grievance) => {
    setTasksBlocked(true)
    setSelected(item)
    setStaffId(item.assigned_staff_user_id ?? '')
    setProgressNote('')
    setResolutionNote(item.resolution_note ?? '')
    setResolutionRemarks('')
    setAfterAttachments([])
    setAfterImageFiles([])
    setAfterVideo(null)
    setUploadProgress(null)
    setProposalSuccess(null)
  }

  const handleUpdate = async (e: FormEvent, nextStatus?: GrievanceStatus) => {
    e.preventDefault()
    if (!selected || (tasksBlocked && (nextStatus === 'resolved' || nextStatus === 'closed'))) return
    setSaving(true)
    setError(null)
    try {
      const updated = await updateDepartmentGrievance(selected.grievance_id, {
        status: nextStatus,
        assigned_staff_user_id: staffId || undefined,
        progress_note: progressNote.trim() || undefined,
        resolution_note: resolutionNote.trim() || undefined,
      })
      setSelected(updated)
      setProgressNote('')
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update grievance')
    } finally {
      setSaving(false)
    }
  }

  const handleProposeResolution = async (e: FormEvent) => {
    e.preventDefault()
    if (!selected || proposing || tasksBlocked) return
    const trimmed = resolutionRemarks.trim()
    if (trimmed.length < 5) {
      setError('Please enter resolution remarks (at least 5 characters).')
      return
    }
    setProposing(true)
    setError(null)
    setProposalSuccess(null)
    setUploadProgress(null)
    try {
      const useMultipart =
        afterVideo !== null || (evidenceStorageEnabled && afterImageFiles.length > 0)
      const updated = useMultipart
        ? await proposeDepartmentResolutionWithEvidence(
            selected.grievance_id,
            {
              resolution_remarks: trimmed,
              images: afterImageFiles,
              video: afterVideo?.file ?? null,
            },
            { onProgress: (pct) => setUploadProgress(pct) },
          )
        : await proposeDepartmentResolution(selected.grievance_id, {
            resolution_remarks: trimmed,
            attachments: afterAttachments,
          })
      setSelected(updated)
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
      setProposalSuccess(t('resolution.proposeSuccess'))
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to propose resolution')
    } finally {
      setProposing(false)
      setUploadProgress(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 flex-1">
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Search Tracking ID
              </span>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="GG-2026-"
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
                Status
              </span>
              <ThemedSelect
                value={statusFilter}
                onChange={(e) => {
                  setLoading(true)
                  setStatusFilter(e.target.value)
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="">All Statuses</option>
                {(['submitted', 'triaged', 'in_review', 'escalated', 'resolved', 'closed'] as const).map((s) => (
                  <option key={s} value={s}>{s.replace('_', ' ')}</option>
                ))}
              </ThemedSelect>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                SLA Risk
              </span>
              <ThemedSelect
                value={slaRiskFilter}
                onChange={(e) => {
                  setLoading(true)
                  setSlaRiskFilter(e.target.value)
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="">All SLA Risks</option>
                <option value="ON_TRACK">ON_TRACK</option>
                <option value="AT_RISK">AT_RISK</option>
                <option value="BREACHED">BREACHED</option>
              </ThemedSelect>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Sort Queue
              </span>
              <ThemedSelect
                value={sortBy}
                onChange={(e) => {
                  setLoading(true)
                  setSortBy(e.target.value as 'created_at' | 'priority_score' | '')
                }}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="priority_score">Highest Priority Score</option>
                <option value="">Newest First</option>
              </ThemedSelect>
            </label>
          </div>
          <Button variant="secondary" onClick={refresh}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p>
        </Card>
      )}

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <p className="gg-state" data-state="loading" role="status">Loading department queue…</p>
        ) : data && data.items.length === 0 ? (
          <p className="gg-state" data-state="empty">No grievances assigned to this department.</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                  <th className="type-body-xs px-5 py-3 w-[150px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>ID</th>
                  <th className="type-body-xs px-4 py-3 min-w-[220px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Title &amp; Category</th>
                  <th className="type-body-xs px-4 py-3 w-[110px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Priority</th>
                  <th className="type-body-xs px-4 py-3 w-[170px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Status</th>
                  <th className="type-body-xs px-5 py-3 text-right sticky right-0 z-10 w-[110px]" style={{ color: 'var(--color-muted)', fontWeight: 600, backgroundColor: 'var(--color-surface)' }}>Manage</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((item) => (
                  <tr key={item.grievance_id} className="transition-colors hover:bg-[var(--color-surface-soft)]" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                    <td className="px-5 py-3.5 type-body-xs font-mono whitespace-nowrap" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {item.grievance_id} {item.identity_protected && <IdentityBadge />}
                    </td>
                    <td className="px-4 py-3.5 max-w-[260px]">
                      <p className="type-body-sm m-0 truncate" style={{ color: 'var(--color-ink)', fontWeight: 500 }} title={item.title}>{item.title}</p>
                      <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-muted)' }} title={item.category}>{item.category}</p>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <PriorityBadge priority={(item.priority ?? 'medium').toUpperCase()} />
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap sticky right-0" style={{ backgroundColor: 'var(--color-canvas)' }}>
                      <Button variant="secondary" onClick={() => openModal(item)}>
                        <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Department Action · ${selected.grievance_id}` : 'Grievance'}
        subtitle={selected?.title}
        ariaLabel="Department grievance action modal"
      >
        {selected && (
          <div className="flex flex-col gap-4">
            <form onSubmit={(e) => handleUpdate(e)} className="flex flex-col gap-4">
              {selected.identity_protected && <IdentityBadge />}
              {error && <p role="alert">{error}</p>}
              {teamFailed && <p role="alert">Team directory unavailable. <button type="button" className="underline" onClick={refresh}>Retry</button></p>}
              <GlassBoxCaseCard separateTasks grievanceId={selected.grievance_id} scope="department" />
              <TaskBoard key={selected.grievance_id} id={selected.grievance_id} officer={false}
                readOnly={['resolved', 'closed', 'pending_citizen_confirmation'].includes(selected.status)}
                onBlocked={setTasksBlocked} />
              <p className="type-body-sm m-0 whitespace-pre-wrap" style={{ color: 'var(--color-body)' }}>
                {selected.description}
              </p>

              <ResolutionEvidenceSection
                beforeAttachments={selected.attachments}
                afterAttachments={selected.resolution_attachments}
                imageCheck={selected.resolution_image_check}
                showMissingCheckNotice={selected.status === 'pending_citizen_confirmation'}
              />

              {(Boolean(selected.complaint_evidence?.length) ||
                Boolean(selected.resolution_evidence?.length)) && (
                <EvidenceViewerSection
                  grievanceId={selected.grievance_id}
                  scope="department"
                  complaintEvidence={selected.complaint_evidence}
                  resolutionEvidence={selected.resolution_evidence}
                />
              )}

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Assign to Department Staff
              </span>
              <ThemedSelect
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                <option value="">Unassigned</option>
                {team.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name} ({m.email})
                  </option>
                ))}
              </ThemedSelect>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Add Progress Note
              </span>
              <textarea
                rows={2}
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="Field inspection scheduled or update for citizen..."
                className="p-3 type-body-sm"
                style={{
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Resolution Note
              </span>
              <textarea
                rows={2}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Final resolution summary..."
                className="p-3 type-body-sm"
                style={{
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button type="submit" variant="secondary" disabled={saving || proposing}>
                Save Notes / Assignment
              </Button>
              {ALLOWED_TRANSITIONS[selected.status].map((nextStatus) => (
                <Button
                  key={nextStatus}
                  type="button"
                  variant={nextStatus === 'resolved' ? 'primary' : 'secondary'}
                  disabled={saving || proposing || (tasksBlocked && (nextStatus === 'resolved' || nextStatus === 'closed'))}
                  onClick={(e) => handleUpdate(e as unknown as FormEvent, nextStatus)}
                >
                  Mark {nextStatus.replace('_', ' ')}
                </Button>
              ))}
            </div>
          </form>

          {proposalSuccess && (
            <p
              role="status"
              className="m-0 p-2.5 type-body-xs"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-primary)',
                borderRadius: 'var(--radius-xs)',
                color: 'var(--color-ink)',
                fontWeight: 600,
              }}
            >
              {proposalSuccess}
            </p>
          )}

          {['triaged', 'in_review', 'escalated', 'reopened'].includes(selected.status) && (
            <form
              onSubmit={handleProposeResolution}
              className="p-3.5 flex flex-col gap-3"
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
                    color: 'var(--color-ink)',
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
                    disabled={proposing || saving}
                    onChange={({ attachments: nextAtts, imageFiles: nextFiles, video: nextVid }) => {
                      setAfterAttachments(nextAtts)
                      setAfterImageFiles(nextFiles)
                      setAfterVideo(nextVid)
                    }}
                  />
                </div>
              </div>

              <div>
                <Button type="submit" variant="primary" disabled={proposing || saving || tasksBlocked}>
                  <span>{t('resolution.proposeBtn')}</span>
                </Button>
              </div>
            </form>
          )}
        </div>
        )}
      </Modal>
    </div>
  )
}
