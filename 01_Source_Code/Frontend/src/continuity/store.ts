import { useSyncExternalStore } from 'react'
import { legacy_createStore as createStore } from 'redux'
import { disputeCitizenResolution, fetchCitizenGrievanceDetail } from '../services/roleWorkspaceService'
import { clearReceipt } from './receipt'
import { clearReport } from './recovery'

type Snapshot = Awaited<ReturnType<typeof fetchCitizenGrievanceDetail>>
type State = { cases: Record<string, Snapshot>; pending: boolean }
type Action = { type: 'refresh'; detail: Snapshot } | { type: 'pending'; value: boolean } | { type: 'clear' }
const empty: State = { cases: {}, pending: false }
const store = createStore((state: State = empty, action: Action) => {
  switch (action.type) {
    case 'refresh': return { ...state, cases: { ...state.cases, [action.detail.grievance_id]: action.detail } }
    case 'pending': return { ...state, pending: action.value }
    case 'clear': return empty
    default: return state
  }
})
export const setPending = (value: boolean) => store.dispatch({ type: 'pending', value })
export function useContinuity() {
  return useSyncExternalStore(store.subscribe, store.getState)
}

let session = 0
export async function signOutContinuity(user: string) {
  session++
  clearReceipt()
  store.dispatch({ type: 'clear' })
  await clearReport(user)
}

export async function disputeAndRefresh(id: string, payload: Parameters<typeof disputeCitizenResolution>[1]) {
  const start = session
  const updated = await disputeCitizenResolution(id, payload)
  // A failed read after a committed dispute must not prompt another dispute.
  const detail = await fetchCitizenGrievanceDetail(id).catch(() => null)
  if (start === session && detail) store.dispatch({ type: 'refresh', detail })
  return updated
}
