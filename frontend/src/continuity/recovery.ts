import { createContext, type ComponentType } from 'react'
import type { SelectedVideoEvidence } from '../services/evidenceMedia'
import type {
  EvidenceCaptureSource,
  Grievance,
  GrievanceAttachment,
  GrievanceCreatePayload,
  GrievanceLanguage,
} from '../services/grievanceService'

export type Answers = Record<string, string | number | boolean>
export type Draft = {
  identityProtected?: boolean
  step: 1 | 2 | 3
  language: GrievanceLanguage
  naturalComplaint: string
  originalText: string | null
  title: string
  description: string
  selectedCategoryName: string
  selectedCategoryId: string
  district: string
  taluka: string
  locality: string
  issuePin?: import("../services/gisService").IssuePin
  attachments: GrievanceAttachment[]
  evidenceImageFiles: File[]
  evidenceCaptureSources?: EvidenceCaptureSource[]
  selectedVideo: Omit<SelectedVideoEvidence, 'previewUrl'> | null
  answers_json: Answers
  followChoice: 'none' | 'follow' | 'file_anyway'
  followedClusterId: string | null
}
export type Policy = {
  version: string
  requires_human_review: boolean
  sensitive: boolean
  identity_hiding: boolean
  missing_fields: string[]
  invalid_fields: string[]
  fields: readonly unknown[]
  department_id: string
  assigned_department: string
}
export type Pending = {
  key: string
  version: string
  payload: Omit<GrievanceCreatePayload, 'analysis_token'> & { answers_json: Answers }
  multipart: boolean
}
export type Saved = { draft: Draft; pending?: Pending }
export type Gateway = {
  policy: (draft: Draft) => Promise<Policy>
  Questions: ComponentType<{ policy: Policy; answers: Answers; onChange: (answers: Answers) => void }>
  // Only 'absent' guarantees there is no committed or in-flight request for this key.
  reconcile: (user: string, key: string) => Promise<Grievance | 'absent' | 'processing'>
  submit: (user: string, request: Pending, draft: Draft, analysisToken?: string) => Promise<Grievance>
}

export const ContinuityGateway = createContext<Gateway | null>(null)

function openDB() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gg-continuity', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('reports')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

// Serialize changes across tabs. A draft save may never replace a confirmed request.
async function change(user: string, edit?: (saved?: Saved) => Saved | undefined) {
  if (!user) throw Error('Sign in to resume your report.')
  const db = await openDB()
  try {
    return await new Promise<Saved | undefined>((resolve, reject) => {
      const tx = db.transaction('reports', edit ? 'readwrite' : 'readonly')
      const store = tx.objectStore('reports')
      const read = store.get(user)
      let result: Saved | undefined
      tx.onabort = () => reject(tx.error ?? Error('Unable to save report.'))
      tx.oncomplete = () => resolve(result)
      read.onsuccess = () => {
        result = read.result
        if (!edit) return
        const updated = edit(result)
        if (updated === result) return
        result = updated
        try {
          if (updated) store.put(updated, user)
          else store.delete(user)
        } catch {
          tx.abort()
        }
      }
    })
  } finally {
    db.close()
  }
}

export const loadReport = (user: string) => change(user)
export const saveDraft = (user: string, draft: Draft) =>
  change(user, old => old?.pending ? old : { draft })

export async function enqueue(user: string, draft: Draft, payload: GrievanceCreatePayload,
                              version: string, multipart: boolean) {
  const { analysis_token: token, ...body } = payload
  const pending: Pending = { key: crypto.randomUUID(), version, multipart,
    payload: { ...body, answers_json: draft.answers_json } }
  const saved = await change(user, old => old?.pending ? old : { draft, pending })
  return saved?.pending?.key === pending.key ? token ?? undefined : undefined
}

const active = new Map<string, Promise<Grievance | undefined>>()
const epochs = new Map<string, number>()
export async function clearReport(user: string) {
  epochs.set(user, (epochs.get(user) ?? 0) + 1)
  active.delete(user)
  await change(user, () => undefined)
}

export function retry(user: string, gateway: Gateway, token?: string) {
  const running = active.get(user)
  if (running) return running
  const epoch = epochs.get(user)
  const recover = async () => {
    const saved = await loadReport(user)
    if (!saved?.pending || !navigator.onLine || epochs.get(user) !== epoch) return
    const { draft, pending } = saved
    const outcome = await gateway.reconcile(user, pending.key)
    if (outcome === 'processing' || epochs.get(user) !== epoch) return
    const matches = (old?: Saved) => old?.pending?.key === pending.key
    let receipt: Grievance
    if (outcome === 'absent') {
      const policy = await gateway.policy(draft)
      if (epochs.get(user) !== epoch || !matches(await loadReport(user))) return
      if (policy.version !== pending.version || policy.missing_fields.length ||
          policy.invalid_fields.length || policy.department_id !== pending.payload.department_id) {
        await change(user, old => matches(old) ? { draft } : old)
        throw Error('Policy changed. Review the updated questions and confirm again.')
      }
      receipt = await gateway.submit(user, pending, draft, token)
    } else receipt = outcome
    if (!receipt?.grievance_id || epochs.get(user) !== epoch) return
    await change(user, old => matches(old) ? undefined : old)
    return receipt
  }
  // Coordinate same-origin tabs as well as concurrent online events.
  const work = navigator.locks
    ? navigator.locks.request('gg-report-' + user, recover)
    : recover()
  const job = work.finally(() => {
    if (active.get(user) === job) active.delete(user)
  })
  active.set(user, job)
  return job
}
