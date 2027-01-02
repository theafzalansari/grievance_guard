/// <reference types="node" />
import 'fake-indexeddb/auto'
import { File as NodeFile } from 'node:buffer'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import * as auth from '../contexts/AuthContext'
import { SubmitGrievancePage } from '../pages/SubmitGrievancePage'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ContinuityGateway, enqueue, loadReport, retry, saveDraft, type Draft, type Gateway } from '../continuity/recovery'
import { loadReceipt, saveReceipt } from '../continuity/receipt'
import { SlaStatus } from '../continuity/status'
import { signOutContinuity, disputeAndRefresh, useContinuity } from '../continuity/store'
import type { Grievance, GrievanceCreatePayload } from '../services/grievanceService'
import * as role from '../services/roleWorkspaceService'

const draft: Draft = {
  language: 'English', step: 3, naturalComplaint: 'road', originalText: null, title: 'road',
  description: 'broken', selectedCategoryName: 'Roads', selectedCategoryId: 'C001',
  district: 'Nanded', taluka: 'Nanded', locality: 'square', attachments: [],
  evidenceImageFiles: [new NodeFile(['proof'], 'road.png', { type: 'image/png' }) as unknown as File], selectedVideo: null,
  answers_json: { access_blocked: false, affected_sites: 10 }, followChoice: 'none', followedClusterId: null,
}
const payload: GrievanceCreatePayload = {
  language: 'English', title: 'road', description: 'broken', analysis_token: 'private-token',
  location: { district: 'Nanded', taluka: 'Nanded', village_or_city: 'square' }, department_id: 'D021',
}
const receipt = { grievance_id: 'GG-42' } as Grievance
const gateway: Gateway = {
  Questions: () => null,
  policy: async () => ({ version: 'V4', sensitive: false, requires_human_review: false, identity_hiding: false, missing_fields: [], invalid_fields: [], fields: [],
    department_id: 'D021', assigned_department: 'Roads' }),
  reconcile: async () => 'absent',
  submit: async () => receipt,
}
afterEach(async () => {
  vi.restoreAllMocks()
  await signOutContinuity('A')
})

it('restores an offline draft and evidence, then coalesces reconnects', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await saveDraft('A', draft)
  expect(await loadReport('B')).toBeUndefined()
  await enqueue('A', draft, payload, 'V4', true)
  await saveDraft('A', { ...draft, description: 'different' })
  const saved = await loadReport('A')
  expect(saved?.draft.description).toBe('broken')
  expect(saved?.draft.evidenceImageFiles[0].size).toBe(5)
  expect(JSON.stringify(saved)).not.toContain('private-token')
  const submit = vi.fn(gateway.submit)
  const api = { ...gateway, submit }
  await retry('A', api)
  expect(submit).not.toHaveBeenCalled()
  online.mockReturnValue(true)
  await Promise.all([retry('A', api), retry('A', api), retry('A', api)])
  expect(submit).toHaveBeenCalledTimes(1)
  expect(submit.mock.calls[0][1].key).toEqual(saved?.pending?.key)
  expect(await loadReport('A')).toBeUndefined()
})

it('reconciles a lost response before policy revalidation or issuing another key', async () => {
  const server = new Map<string, Grievance>()
  const api: Gateway = {
    ...gateway,
    reconcile: async (_, key) => server.get(key) ?? 'absent',
    submit: async (_, request) => {
      server.set(request.key, receipt)
      throw Error('disconnected')
    },
  }
  await enqueue('A', draft, payload, 'V4', true)
  await expect(retry('A', api)).rejects.toThrow('disconnected')
  await enqueue('A', draft, payload, 'V4', true)
  expect(await retry('A', { ...api, policy: vi.fn() })).toEqual(receipt)
  expect(server.size).toBe(1)
  expect(await loadReport('A')).toBeUndefined()
})

it('preserves valid false answers on stale policy and removes all private data at logout', async () => {
  await enqueue('A', draft, payload, 'V3', true)
  await retry('A', { ...gateway, reconcile: async () => 'processing' })
  expect((await loadReport('A'))?.pending).toBeDefined()
  await expect(retry('A', gateway)).rejects.toThrow('Policy changed')
  const saved = await loadReport('A')
  expect(saved?.pending).toBeUndefined()
  expect(saved?.draft.answers_json.access_blocked).toBe(false)
  await signOutContinuity('A')
  expect(await loadReport('A')).toBeUndefined()
})

it('refreshes a disputed case and displays server status', async () => {
  vi.spyOn(role, 'disputeCitizenResolution').mockResolvedValue(receipt)
  vi.spyOn(role, 'fetchCitizenGrievanceDetail').mockResolvedValue({
    grievance_id: 'GG-42', status: 'escalated',
  } as role.CitizenGrievanceSummary)
  await disputeAndRefresh('GG-42', { dispute_reason: 'still broken' })
  function View() { return <p>{useContinuity().cases['GG-42']?.status}</p> }
  render(<><View /><SlaStatus due_date="2000-01-01T00:00:00Z" risk_classification="BREACHED" notification="mock_recorded" /></>)
  expect(screen.getByText('escalated')).toBeTruthy()
  expect(screen.getByText(/overdue/)).toBeTruthy()
  expect(screen.getByText(/Recorded in demo/)).toBeTruthy()
})

vi.mock('../hooks/useReferenceData', () => ({
  useReferenceData: () => ({ categories: [], departments: [] }),
}))
vi.mock('../services/healthService', () => ({ fetchHealthStatus: async () => ({}) }))

function mount(api: Gateway) {
  vi.spyOn(auth, 'useOptionalAuth').mockReturnValue({
    user: { user_id: 'A', role: 'citizen' },
  } as ReturnType<typeof auth.useAuth>)
  return render(<MemoryRouter>
    <ContinuityGateway.Provider value={api}>
      <SubmitGrievancePage embedded />
    </ContinuityGateway.Provider>
  </MemoryRouter>)
}

it('mounts restored questions with typed answers and requires fresh confirmation', async () => {
  await saveDraft('A', { ...draft, evidenceImageFiles: [] })
  const page = mount({ ...gateway, Questions: ({ answers }) => <p>Blocked {String(answers.access_blocked)}</p> })
  expect(await screen.findByText('Blocked false')).toBeTruthy()
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  page.unmount()
})

it('reloads the pending submit page offline and recovers one receipt on repeated online events', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await enqueue('A', draft, payload, 'V4', true)
  const submit = vi.fn(async () => ({ ...receipt, title: 'Road', status: 'submitted',
    created_at: new Date().toISOString() } as Grievance))
  const page = mount({ ...gateway, submit })
  await screen.findByText('Check submission')
  expect(submit).not.toHaveBeenCalled()
  online.mockReturnValue(true)
  act(() => {
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('online'))
  })
  await screen.findByText('GG-42')
  expect(submit).toHaveBeenCalledTimes(1)
  expect(await loadReport('A')).toBeUndefined()
  page.unmount()
  expect(loadReceipt('A')?.grievance_id).toBe('GG-42')
  await signOutContinuity('A')
  expect(loadReceipt('A')).toBeNull()
})

it('restores the same receipt on remount without media or resubmission and clears it on reset', async () => {
  await enqueue('A', draft, payload, 'V4', true)
  const submit = vi.fn(async () => ({
    ...receipt, grievance_id: 'GG-2027-000004', title: 'Pothole', assigned_department: 'Roads',
    status: 'submitted', created_at: '2027-01-02T10:00:00Z', language: 'English', category: 'Roads',
    description: 'private details', attachments: [{ data_base64: 'private-media' }],
  } as Grievance))
  const api = { ...gateway, submit }
  const page = mount(api)
  await screen.findByText('GG-2027-000004')
  page.unmount()
  expect(loadReceipt('B')).toBeNull()
  expect(JSON.stringify(sessionStorage)).not.toMatch(/private details|private-media|private-token/)
  const restored = mount(api)
  await screen.findByText('GG-2027-000004')
  expect(screen.getByText('Pothole')).toBeInTheDocument()
  expect(submit).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Submit Another Grievance' }))
  expect(loadReceipt('A')).toBeNull()
  restored.unmount()
})

it('omits protected titles and ignores corrupted receipt data', () => {
  saveReceipt('A', { ...receipt, title: 'private title', identity_protected: true,
    status: 'submitted', created_at: new Date().toISOString() })
  expect(JSON.stringify(sessionStorage)).not.toContain('private title')
  sessionStorage.setItem('gg_last_receipt_v1', '{')
  expect(loadReceipt('A')).toBeNull()
})
