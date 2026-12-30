import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { RecurrenceReview } from '../components/RecurrenceReview'
import * as api from '../services/apiClient'

it('distinguishes reports from incidents even without an explicit cluster ID', async () => {
  const reports = Array.from({ length: 5 }, (_, i) => ({
    grievance_id: 'DEMO-' + i, submitted: '2025-12-01',
  }))
  vi.spyOn(api, 'apiGet').mockResolvedValue({
    truncated: false,
    findings: [{
      area: 'Area 1', locality: null, subcategory: 'Pipeline leakage', classification: 'single_incident',
      report_count: 5, distinct_incident_count: 1, uncertainty: ['Approximate area'],
      episodes: [{ incident_id: null, follows_repair: null, reports }],
      related_road_reports: [], recommendation: 'Inspect the site', hypothesis: null,
    }],
  })
  render(<RecurrenceReview />)
  fireEvent.click(screen.getByRole('button', { name: 'Review incidents' }))
  expect(await screen.findByText(/Reports: 5 .*Distinct incidents: 1 .*One likely incident/)).toBeInTheDocument()
})
