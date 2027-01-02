import { ThemedSelect } from './ThemedSelect'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useOptionalAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import {
  assignOfficerGrievance,
  fetchAssignableStaff,
  type AssignableStaffMember,
  type Grievance,
} from '../services/grievanceService'
import { fetchDepartments, type DepartmentDirectoryItem } from '../services/referenceService'
import { Button } from './Button'

interface GrievanceAssignmentPanelProps {
  grievance: Grievance
  onAssigned: (updated: Grievance) => void
}

export function GrievanceAssignmentPanel({ grievance, onAssigned }: GrievanceAssignmentPanelProps) {
  const { t } = useLanguage()
  const auth = useOptionalAuth()
  const userRole = auth?.user?.role
  const canAssign = userRole === 'officer' || userRole === 'admin'

  const [departments, setDepartments] = useState<DepartmentDirectoryItem[]>([])
  const [staff, setStaff] = useState<AssignableStaffMember[]>([])
  const [deptId, setDeptId] = useState(grievance.department_id ?? '')
  const [staffId, setStaffId] = useState(grievance.assigned_staff_user_id ?? '')
  const [note, setNote] = useState('')
  const [loadingRefs, setLoadingRefs] = useState(true)
  const [refsFailed, setRefsFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    setDeptId(grievance.department_id ?? '')
    setStaffId(grievance.assigned_staff_user_id ?? '')
    setNote('')
    setError(null)
    setSuccess(null)
  }, [grievance.grievance_id, grievance.department_id, grievance.assigned_staff_user_id])

  useEffect(() => {
    if (!canAssign) return
    const controller = new AbortController()
    setLoadingRefs(true)
    Promise.all([
      fetchDepartments(controller.signal),
      fetchAssignableStaff(deptId || undefined, controller.signal),
    ])
      .then(([deptRes, staffRes]) => {
        if (controller.signal.aborted) return
        setRefsFailed(false)
        setDepartments(deptRes.items)
        setStaff(staffRes.items)
      })
      .catch(() => {
        if (!controller.signal.aborted) setRefsFailed(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRefs(false)
      })
    return () => controller.abort()
  }, [canAssign, deptId, attempt])

  const eligibleStaff = useMemo(() => {
    if (!deptId) return staff
    return staff.filter((s) => s.role === 'officer' || s.department_id === deptId)
  }, [staff, deptId])

  if (!canAssign) return null

  const isReassignment = Boolean(
    (grievance.department_id && grievance.department_id !== deptId) ||
      (grievance.assigned_staff_user_id && grievance.assigned_staff_user_id !== staffId),
  )

  // Officers cannot transfer an already-assigned grievance to a different department
  const departmentLocked = Boolean(
    userRole === 'officer' && (auth?.user?.department_id || grievance.department_id),
  )

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (refsFailed || loadingRefs || saving) return
    if (!deptId) {
      setError(t('assignment.deptRequired'))
      return
    }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const updated = await assignOfficerGrievance(grievance.grievance_id, {
        department_id: deptId,
        assigned_staff_user_id: staffId || null,
        reason: note.trim() || null,
      })
      setSuccess(t('assignment.saved'))
      setNote('')
      onAssigned(updated)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to assign grievance')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="sm:col-span-2 lg:col-span-3 p-4 flex flex-col gap-3"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--radius-xs)',
      }}
    >
      <h4 className="type-heading-sm m-0">{t('assignment.title')}</h4>
      {refsFailed && <p role="alert">Department or staff directory unavailable.
        <button type="button" disabled={loadingRefs} className="ml-2 underline" onClick={() => setAttempt(n => n + 1)}>Retry</button>
      </p>}
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('assignment.departmentLabel')}
            </span>
            <ThemedSelect
              aria-label={t('assignment.departmentLabel')}
              value={deptId}
              disabled={departmentLocked || loadingRefs}
              onChange={(e) => {
                setDeptId(e.target.value)
                setStaffId('')
              }}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
              }}
            >
              <option value="">Select department…</option>
              {departments.map((d) => (
                <option key={d.department_id} value={d.department_id}>
                  {d.department_name}
                </option>
              ))}
            </ThemedSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              {t('assignment.staffLabel')}
            </span>
            <ThemedSelect
              aria-label={t('assignment.staffLabel')}
              value={staffId}
              disabled={loadingRefs || refsFailed}
              onChange={(e) => setStaffId(e.target.value)}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
              }}
            >
              <option value="">Unassigned</option>
              {eligibleStaff.map((s) => (
                <option key={s.user_id} value={s.user_id}>
                  {s.full_name} ({s.role})
                </option>
              ))}
            </ThemedSelect>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
            {t('assignment.noteLabel')}
          </span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('assignment.notePlaceholder')}
            className="px-3 type-body-sm"
            style={{
              minHeight: 'var(--target-min-height)',
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--color-hairline)',
              backgroundColor: 'var(--color-canvas)',
            }}
          />
        </label>

        {error && (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            {error} <button type="submit" disabled={saving || refsFailed || loadingRefs} className="underline">Retry</button>
          </p>
        )}
        {success && (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
            {success}
          </p>
        )}

        <div>
          <Button type="submit" variant="primary" disabled={saving || loadingRefs || refsFailed}>
            {saving
              ? 'Saving…'
              : isReassignment
                ? t('assignment.reassignBtn')
                : t('assignment.assignBtn')}
          </Button>
        </div>
      </form>

      {grievance.assignment_history && grievance.assignment_history.length > 0 && (
        <div className="pt-2 flex flex-col gap-1.5" style={{ borderTop: '1px solid var(--color-hairline)' }}>
          <span className="type-body-xs font-semibold" style={{ color: 'var(--color-muted)' }}>
            {t('assignment.historyTitle')}
          </span>
          {grievance.assignment_history.map((h, idx) => (
            <div key={idx} className="type-body-xs" style={{ color: 'var(--color-body)' }}>
              <strong>
                {String(h.previous_department_name || h.previous_department_id || 'Unassigned')}
                {h.previous_staff_user_id ? ` → ${String(h.previous_staff_user_id)}` : ''}
              </strong>
              {' ⇒ '}
              <strong>
                {String(h.new_department_name || h.new_department_id)}
                {h.new_staff_name ? ` → ${String(h.new_staff_name)}` : h.new_staff_user_id ? ` → ${String(h.new_staff_user_id)}` : ''}
              </strong>
              {' · '}
              <span style={{ color: 'var(--color-muted)' }}>
                {String(h.reason || '')}
                {h.assigned_by_name ? ` (by ${String(h.assigned_by_name)})` : ''}
                {h.timestamp ? ` · ${new Date(String(h.timestamp)).toLocaleString()}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
