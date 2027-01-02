import { IdentityBadge } from '../../components/IdentityProtection'
import { PolicyActivation } from '../../components/PolicyActivation'
import { FieldReview } from '../../components/FieldReview'
import { apiPost } from '../../services/apiClient'
import { SeniorAlerts, TaskBoard } from '../../components/TaskBoard'
import { CaseQueue } from '../../components/CaseQueue'
import { CaseEvidence } from '../../components/CaseEvidence'
import { ThemedSelect } from '../../components/ThemedSelect'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Card, Modal } from '../../components'
import { EvidenceViewerSection } from '../../components/EvidenceViewerSection'
import { GlassBoxCaseCard } from '../../components/GlassBoxCaseCard'
import { useLanguage } from '../../contexts/LanguageContext'
import {
  assignAdminGrievance,
  fetchAdminDepartments,
  fetchAdminOfficers,
  type DepartmentPerformanceItem,
  type OfficerPerformanceItem,
} from '../../services/adminOpsService'
import {
  fetchGrievanceById,
  fetchGrievances,
  type Grievance,
  type GrievanceListResponse,
  type GrievanceStatus,
} from '../../services/grievanceService'

export function AdminGrievancesPage() {
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('search') ?? '')
  const [statusFilter, setStatusFilter] = useState<GrievanceStatus | ''>('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [slaRiskFilter, setSlaRiskFilter] = useState<'ON_TRACK' | 'AT_RISK' | 'BREACHED' | ''>('')
  const [sortBy, setSortBy] = useState<'created_at' | 'priority_score' | ''>('priority_score')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<GrievanceListResponse | null>(null)
  const [departments, setDepartments] = useState<DepartmentPerformanceItem[]>([])
  const [officers, setOfficers] = useState<OfficerPerformanceItem[]>([])
  const [selected, setSelected] = useState<Grievance | null>(null)
  const [assignDeptId, setAssignDeptId] = useState('')
  const [assignStaffId, setAssignStaffId] = useState('')
  const [assignReason, setAssignReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [tasksBlocked, setTasksBlocked] = useState(true)
  const [directoryFailed, setDirectoryFailed] = useState(false)
  const [detailFailed, setDetailFailed] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((n) => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchAdminDepartments(controller.signal),
      fetchAdminOfficers(controller.signal),
    ]).then(([deptRes, offRes]) => {
      if (controller.signal.aborted) return
      setDepartments(deptRes.items)
      setOfficers(offRes.items)
      setDirectoryFailed(false)
    }).catch(() => { if (!controller.signal.aborted) setDirectoryFailed(true) })
    return () => controller.abort()
  }, [refreshTick])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    fetchGrievances(
      {
        search: search || undefined,
        status: statusFilter,
        department: departmentFilter || undefined,
        sla_risk: slaRiskFilter,
        sort_by: sortBy,
        page,
        page_size: 12,
      },
      controller.signal,
    )
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load grievances')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [search, statusFilter, departmentFilter, slaRiskFilter, sortBy, page, refreshTick])

  const openModal = async (item: Grievance) => {
    setFeedback(null)
    setTasksBlocked(true)
    setDetailFailed(false)
    try {
      const full = await fetchGrievanceById(item.grievance_id)
      setSelected(full)
      setAssignDeptId(full.department_id ?? '')
      setAssignStaffId(full.assigned_staff_user_id ?? '')
      setAssignReason('')
    } catch {
      setDetailFailed(true)
      setSelected(item)
      setAssignDeptId(item.department_id ?? '')
      setAssignStaffId(item.assigned_staff_user_id ?? '')
      setAssignReason('')
    }
  }

  const eligibleOfficers = useMemo(() => {
    if (!assignDeptId) return officers.filter((o) => o.is_active)
    return officers.filter(
      (o) => o.is_active && (o.role === 'officer' || o.department_id === assignDeptId),
    )
  }, [officers, assignDeptId])

  const isReassignment = Boolean(
    selected &&
      ((selected.department_id && selected.department_id !== assignDeptId) ||
        (selected.assigned_staff_user_id && selected.assigned_staff_user_id !== assignStaffId)),
  )

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!selected || !assignDeptId) return
    if (isReassignment && !assignReason.trim()) {
      setFeedback(t('adminOps.reassignmentReasonRequired'))
      return
    }
    setSaving(true)
    setFeedback(null)
    try {
      const updated = await assignAdminGrievance(selected.grievance_id, {
        department_id: assignDeptId,
        assigned_staff_user_id: assignStaffId || null,
        reason: assignReason.trim() || null,
      })
      setSelected(updated)
      setAssignReason('')
      setFeedback(t('adminOps.assignmentSaved'))
      refresh()
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save assignment')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PolicyActivation />
      <SeniorAlerts select={id => { setPage(1); setSearch(id) }} />
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            aria-label="Search grievance ID"
            placeholder="Search GG-2026-…"
            value={search}
            onChange={(e) => {
              setPage(1)
              setSearch(e.target.value)
            }}
            className="px-3 type-body-sm"
            style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
          />
          <ThemedSelect
            aria-label="Filter Status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1)
              setStatusFilter(e.target.value as GrievanceStatus | '')
            }}
            className="px-3 type-body-sm"
            style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
          >
            <option value="">All Statuses</option>
            {(['submitted', 'triaged', 'in_review', 'escalated', 'pending_citizen_confirmation', 'reopened', 'resolved', 'closed'] as const).map((st) => (
              <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
            ))}
          </ThemedSelect>
          <input
            type="text"
            aria-label="Filter Department"
            placeholder="Department name…"
            value={departmentFilter}
            onChange={(e) => {
              setPage(1)
              setDepartmentFilter(e.target.value)
            }}
            className="px-3 type-body-sm"
            style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
          />
          <ThemedSelect
            aria-label="Filter SLA Risk"
            value={slaRiskFilter}
            onChange={(e) => {
              setPage(1)
              setSlaRiskFilter(e.target.value as typeof slaRiskFilter)
            }}
            className="px-3 type-body-sm"
            style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
          >
            <option value="">All SLA Risks</option>
            <option value="ON_TRACK">ON_TRACK</option>
            <option value="AT_RISK">AT_RISK</option>
            <option value="BREACHED">BREACHED</option>
          </ThemedSelect>
          <div className="flex gap-2">
            <ThemedSelect
              aria-label="Sort Queue"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="flex-1 px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            >
              <option value="priority_score">{t('priority.sortHighest')}</option>
              <option value="">{t('priority.sortNewest')}</option>
            </ThemedSelect>
            <Button variant="secondary" onClick={refresh}>
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p>
        </Card>
      )}

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <p className="gg-state" data-state="loading" role="status">Loading grievances…</p>
        ) : data && data.items.length === 0 ? (
          <p className="gg-state" data-state="empty">No matching grievances found.</p>
        ) : (
          <>
            <CaseQueue items={data?.items ?? []} action="Manage" onOpen={openModal} />
            {data && data.total_pages > 1 && (
              <div className="flex items-center justify-between px-6 py-3" style={{ backgroundColor: 'var(--color-surface)' }}>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Page {data.page} of {data.total_pages}
                </span>
                <div className="flex gap-2">
                  <Button variant="secondary" disabled={data.page <= 1} onClick={() => setPage((p) => p - 1)}>
                    <ChevronLeft size={14} aria-hidden="true" /> Prev
                  </Button>
                  <Button variant="secondary" disabled={data.page >= data.total_pages} onClick={() => setPage((p) => p + 1)}>
                    Next <ChevronRight size={14} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        maxWidth="800px"
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Admin Case Control · ${selected.grievance_id}` : 'Case Control'}
        subtitle={selected?.title}
      >
        {selected && (
          <div className="flex flex-col gap-4">
            {detailFailed && <p role="alert">Only the case summary is available. <button type="button" className="underline" onClick={() => void openModal(selected)}>Retry</button></p>}
            {directoryFailed && <p role="alert">Assignment directory unavailable. <button type="button" className="underline" onClick={refresh}>Retry</button></p>}
            <p className="type-body-sm m-0" style={{ color: 'var(--color-body)' }}>{selected.description}</p>

            {(Boolean(selected.complaint_evidence?.length) ||
              Boolean(selected.resolution_evidence?.length)) && (
              <EvidenceViewerSection
                grievanceId={selected.grievance_id}
                scope="grievances"
                complaintEvidence={selected.complaint_evidence}
                resolutionEvidence={selected.resolution_evidence}
              />
            )}

            {/* Assignment & Reassignment Form */}
            <form onSubmit={(e) => void handleAssignSubmit(e)} className="p-4 flex flex-col gap-3" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
              <h4 className="type-heading-sm m-0">{t('adminOps.assignTitle')}</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Department</span>
                  <ThemedSelect
                    aria-label="Assign Department"
                    value={assignDeptId}
                    onChange={(e) => setAssignDeptId(e.target.value)}
                    required
                    className="px-3 type-body-sm"
                    style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
                  >
                    <option value="">Select department…</option>
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                    ))}
                  </ThemedSelect>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Officer / Staff</span>
                  <ThemedSelect
                    aria-label="Assign Officer"
                    value={assignStaffId}
                    onChange={(e) => setAssignStaffId(e.target.value)}
                    className="px-3 type-body-sm"
                    style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
                  >
                    <option value="">Unassigned</option>
                    {eligibleOfficers.map((o) => (
                      <option key={o.user_id} value={o.user_id}>{o.full_name} ({o.role})</option>
                    ))}
                  </ThemedSelect>
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                  {isReassignment ? t('adminOps.reassignmentReasonLabel') : 'Assignment Note (Optional)'}
                </span>
                <input
                  type="text"
                  placeholder={isReassignment ? 'Mandatory reason for reassignment…' : 'Optional note…'}
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  className="px-3 type-body-sm"
                  style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
                />
              </label>
              {feedback && <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{feedback}</p>}
              <div>
                <Button type="submit" variant="primary" disabled={saving || directoryFailed || !assignDeptId}>
                  {saving ? 'Saving…' : isReassignment ? t('adminOps.reassignBtn') : t('adminOps.assignBtn')}
                </Button>
              </div>
            </form>

            {selected.assignment_history && selected.assignment_history.length > 0 && (
              <div className="p-3" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}>
                <p className="type-body-xs m-0 mb-2 font-semibold" style={{ color: 'var(--color-muted)' }}>Assignment History</p>
                {selected.assignment_history.map((h, i) => (
                  <p key={i} className="type-body-xs m-0 mb-1">
                    {String(h.previous_department_id || 'Unassigned')} → {String(h.new_department_id)} ({String(h.reason)})
                  </p>
                ))}
              </div>
            )}

            {selected.category_id === 'C028' && <button disabled={tasksBlocked} onClick={async () => {
              if (!window.confirm('Verify that only the routing error was reported and no underlying work remains?')) return
              try {
                const result = await apiPost<{status:string}, object>(
                  '/api/v1/admin/grievances/'+encodeURIComponent(selected.grievance_id)+'/verify-routing?no_remaining_work=true', {})
                setFeedback('Routing review · '+result.status)
              } catch { setFeedback('Routing verification unavailable. Check assignment, policy and tasks.') }
            }}>Verify administrative reassignment</button>}
            {selected.identity_protected && <IdentityBadge />}
            <FieldReview key={selected.grievance_id} record={selected} />
                  <CaseEvidence record={selected} />
            <TaskBoard key={selected.grievance_id} id={selected.grievance_id} officer
                readOnly={['resolved', 'closed', 'pending_citizen_confirmation'].includes(selected.status)}
                onBlocked={setTasksBlocked} />
            <GlassBoxCaseCard separateTasks grievanceId={selected.grievance_id} scope="officer" />
          </div>
        )}
      </Modal>
    </div>
  )
}
