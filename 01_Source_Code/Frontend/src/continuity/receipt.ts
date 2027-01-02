import type { Grievance } from '../services/grievanceService'

export type Receipt = Pick<Grievance,
  'grievance_id' | 'title' | 'department_id' | 'assigned_department' | 'status' | 'created_at' |
  'submission_date' | 'identity_protected' | 'language' | 'category' | 'subcategory' |
  'attachments' | 'complaint_evidence' | 'linked_incident' | 'follow_cluster_status' | 'follow_cluster_message'
>

const key = 'gg_last_receipt_v1'

export function clearReceipt() {
  try { sessionStorage.removeItem(key) } catch { /* Storage may be disabled. */ }
}

export function saveReceipt(owner: string, receipt: Grievance, protectedDraft = false) {
  if (!owner) return
  const restricted = protectedDraft || receipt.identity_protected || receipt.is_sensitive || receipt.identity_hiding_required
  // Never spread the API response here. It may include media, case history and personal data.
  const summary: Receipt = {
    grievance_id: receipt.grievance_id,
    title: restricted ? '' : (receipt.title ?? '').replace(/\S+@\S+|\+?\d(?:[ .()-]*\d){6,}/g, '[redacted]'),
    department_id: receipt.department_id,
    assigned_department: receipt.assigned_department,
    status: receipt.status,
    created_at: receipt.submission_date ?? receipt.created_at,
    identity_protected: Boolean(restricted),
    language: receipt.language,
    category: restricted ? '' : receipt.category,
  }
  try {
    sessionStorage.setItem(key, JSON.stringify({ owner, summary }))
  } catch {
    clearReceipt()
  }
}

export function loadReceipt(owner: string): Receipt | null {
  if (!owner) return null
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (saved?.owner !== owner) return null
    const s = saved.summary
    if (typeof s?.grievance_id !== 'string' || !/^GG-\d+(?:-\d+)?$/.test(s.grievance_id) || !Number.isFinite(Date.parse(s.created_at)) ||
        typeof s.title !== 'string' || typeof s.status !== 'string' ||
        (s.assigned_department != null && typeof s.assigned_department !== 'string')) return null
    return {
      grievance_id: s.grievance_id, title: s.title, status: s.status, created_at: s.created_at,
      department_id: typeof s.department_id === 'string' ? s.department_id : undefined,
      assigned_department: s.assigned_department, identity_protected: s.identity_protected === true,
      category: typeof s.category === 'string' ? s.category : '',
      language: s.language === 'Marathi' || s.language === 'Hindi' ? s.language : 'English',
    }
  } catch {
    return null
  }
}
