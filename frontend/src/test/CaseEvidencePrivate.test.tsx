import { render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { CaseEvidence } from '../components/CaseEvidence'
import type { Grievance } from '../services/grievanceService'

vi.mock('../components/EvidenceViewerSection', () => ({
  EvidenceViewerSection: ({ grievanceId }: { grievanceId: string }) => <div>{grievanceId}</div>,
}))
vi.mock('../components/AIImageDetectionCard', () => ({
  AIImageDetectionCard: ({ hasComplaintImages, hasResolutionImages }: { hasComplaintImages: boolean; hasResolutionImages: boolean }) =>
    <div>{String(hasComplaintImages)} / {String(hasResolutionImages)}</div>,
}))
it('shows private evidence on a resolved case and screens images only', () => {
  const record = { grievance_id: 'GG-42', status: 'resolved', complaint_evidence: [{evidence_type:'image'}],
    resolution_evidence: [{evidence_type:'video'}] } as Grievance
  render(<CaseEvidence record={record} />)
  expect(screen.getByText('GG-42')).toBeTruthy()
  expect(screen.getByText('true / false')).toBeTruthy()
})
