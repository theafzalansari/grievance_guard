import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RecurrenceReview } from '../components/RecurrenceReview'
import { gateway } from '../continuity/gateway'
import * as client from '../services/apiClient'
import * as grievances from '../services/grievanceService'
import type { Draft, Pending } from '../continuity/recovery'

afterEach(() => { vi.restoreAllMocks() })

it('displays officer recurrence citations, dates and a partial-data warning', async () => {
  const get = vi.spyOn(client,'apiGet').mockResolvedValue({truncated:true,findings:[{
    area:'Nanded', locality:'Square', subcategory:'Water', classification:'recurring',
    episodes:[{incident_id:'I2',follows_repair:'2026-01-03',
      reports:[{grievance_id:'GG-2',submitted:'2026-02-01'}]}],
    uncertainty:['Possible location mismatch'], recommendation:'Inspect pipe',
    hypothesis:'Possible leak', related_road_reports:[{grievance_id:'GG-3',submitted:'2026-02-03'}]
  }]})
  render(<RecurrenceReview/>)
  fireEvent.click(screen.getByText('Review incidents'))
  expect(await screen.findByText(/Partial results/)).toBeTruthy()
  expect(get.mock.calls[0][0]).toContain('/api/v1/recurrence/hotspots?taluka=Nanded')
  expect(screen.getByText(/Related road report GG-3/)).toBeTruthy()
  expect(screen.getByText('Post-Repair Recurrence')).toBeTruthy()
})

it('uses the existing keyed clients for both forms of evidence', async () => {
  const json = vi.spyOn(grievances,'createGrievance').mockResolvedValue({} as grievances.Grievance)
  const media = vi.spyOn(grievances,'createGrievanceWithEvidence').mockResolvedValue({} as grievances.Grievance)
  const draft = { evidenceImageFiles:[] } as unknown as Draft
  const request = {key:'stable',version:'V4',payload:{answers_json:{blocked:false}}} as unknown as Pending
  await gateway.submit('citizen',request,draft)
  await gateway.submit('citizen',{...request,multipart:true},draft)
  expect(json).toHaveBeenCalledWith(expect.objectContaining({expected_owner:'citizen',policy_version:'V4'}),'stable')
  expect(media).toHaveBeenCalledWith(expect.objectContaining({answers_json:{blocked:false}}),
    expect.anything(),{idempotencyKey:'stable'})
})
