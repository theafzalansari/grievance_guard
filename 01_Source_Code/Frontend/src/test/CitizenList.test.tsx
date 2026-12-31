import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { CitizenGrievancesPage } from '../pages/citizen/CitizenGrievancesPage'

const state = vi.hoisted(() => ({ user: { user_id: 'a' }, list: vi.fn(), detail: vi.fn() }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => state }))
vi.mock('../services/roleWorkspaceService', () => ({
  fetchCitizenGrievances: state.list,
  fetchCitizenGrievanceDetail: state.detail,
}))

const page = (id: string) => ({
  items: [{ grievance_id: id, title: 'Leak', category: 'Water', status: 'submitted' }],
  total_pages: 2,
})

it('retains rows on failed refresh, retries, and isolates accounts even with late responses', async () => {
  let complete!: (value: unknown) => void
  state.list.mockResolvedValueOnce(page('GG-A'))
    .mockRejectedValueOnce(new Error('timeout'))
    .mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
    .mockResolvedValueOnce(page('GG-B'))
    .mockResolvedValueOnce(page('GG-C'))
  const view = () => <StrictMode><CitizenGrievancesPage /></StrictMode>
  const { rerender } = render(view())
  await screen.findByText('GG-A')
  expect(state.list).toHaveBeenCalledTimes(1)
  expect(state.detail).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Refresh'))
  await screen.findByText('timeout')
  expect(screen.getByText('GG-A')).toBeTruthy()
  fireEvent.click(screen.getByText('Retry'))
  await waitFor(() => expect(state.list).toHaveBeenCalledTimes(3))
  expect(screen.getByText('Refreshing...').closest('button')?.disabled).toBe(true)
  state.user = { user_id: 'b' }
  rerender(view())
  expect(screen.queryByText('GG-A')).toBeNull()
  await screen.findByText('GG-B')
  await act(async () => complete(page('GG-A')))
  expect(screen.queryByText('GG-A')).toBeNull()
  fireEvent.click(screen.getByText('Next'))
  await screen.findByText('GG-C')
  expect(state.list.mock.lastCall?.[0].page).toBe(2)
})
