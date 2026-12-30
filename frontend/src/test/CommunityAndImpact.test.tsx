import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { CommunityVerification } from '../components/CommunityVerification'
import { TaskBoard } from '../components/TaskBoard'
import { apiGet, apiPost } from '../services/apiClient'

vi.mock('../services/apiClient', () => ({ apiGet: vi.fn(), apiPost: vi.fn() }))

it('shows the impact before completion and announces an actual unlock', async () => {
  const user = userEvent.setup()
  const task = { owner: 'Water', deadline: '2026-12-31', history: [], blocked_by: [], status: 'open' }
  vi.mocked(apiGet).mockResolvedValueOnce({ revision: 3, tasks: [
    { ...task, key: 'Pipe', unlocks: ['Road'] },
    { ...task, key: 'Road', status: 'blocked', blocked_by: ['Pipe'] },
  ] })
  vi.mocked(apiPost).mockResolvedValueOnce({ revision: 4, tasks: [
    { ...task, key: 'Pipe', status: 'done' }, { ...task, key: 'Road' },
  ] })
  render(<TaskBoard id="G1" officer />)
  await user.click(screen.getByText('View tasks'))
  expect(await screen.findByText(/Completing Pipe unlocks/)).toHaveTextContent('Road')
  await user.click(screen.getByText('Complete Pipe'))
  expect(await screen.findByRole('status')).toHaveTextContent('Ready to start now · Road')
})

it('sends a single observation tied to the displayed proposal', async () => {
  const user = userEvent.setup()
  const summary = { available: true, round_id: 'round', fixed: 0, persists: 0, can_vote: true, proposed_at: '2026-12-31' }
  vi.mocked(apiGet).mockResolvedValueOnce(summary)
  vi.mocked(apiPost).mockResolvedValueOnce({ ...summary, can_vote: false, mine: 'persists', persists: 1 })
  render(<CommunityVerification id="G2" />)
  await user.click(screen.getByText('Check incident'))
  await user.click(await screen.findByText('Issue still exists'))
  expect(apiPost).toHaveBeenCalledWith('/api/v1/citizen/grievances/G2/community', { round_id: 'round', result: 'persists' })
  expect(await screen.findByText(/observation was recorded/)).toBeInTheDocument()
  expect(screen.queryByText('I saw the fix')).toBeNull()
})
