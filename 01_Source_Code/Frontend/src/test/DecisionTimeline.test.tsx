import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { DecisionTimeline } from '../components/DecisionTimeline'

afterEach(cleanup)
const ai = { event_id: 'a1', actor_type: 'AI_SYSTEM', event_type: 'POLICY_CHECK', timestamp: '2026-12-29T10:00:00Z', confidence: 0, model_name: 'test-model', policy_rule_id: 'RULE_1', actor_id: 'private-id', reasoning_summary: 'test summary' }

it('orders events without mutating them and exposes logged evidence', () => {
  const events = [{ event_id: 'b', actor_type: 'officer', event_type: 'REVIEW', timestamp: '2026-12-29T11:00:00Z' }, ai]
  render(<DecisionTimeline events={events} restricted={false} review={false} />)
  expect(screen.getAllByRole('listitem')[0].textContent).toContain('POLICY CHECK')
  expect(events[0].event_id).toBe('b')
  fireEvent.click(screen.getByText('POLICY CHECK'))
  expect(screen.getByText('test summary').closest('details')?.open).toBe(true)
  expect(screen.getByText(/· 0$/)).toBeTruthy()
  expect(screen.getByText(/test-model/)).toBeTruthy()
})
it('omits protected text and actor IDs while retaining policy evidence', () => {
  render(<DecisionTimeline events={[ai]} restricted review />)
  expect(screen.queryByText(/test summary|private-id/)).toBeNull()
  expect(screen.getByText('RULE_1', { exact: false })).toBeTruthy()
})
it('shows no invented events', () => {
  render(<DecisionTimeline restricted review={false} />)
  expect(screen.queryByRole('listitem')).toBeNull()
})
