import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EvidenceReview, PublicEvidenceTrace } from '../components/extensions/EvidenceReview'
import { PolicyFields } from '../components/extensions/PolicyFields'
import { PolicyVersionPreview } from '../components/extensions/PolicyVersionPreview'
import { RecurrenceEvidencePanel } from '../components/extensions/RecurrenceEvidencePanel'
import { TaskBoardPanel } from '../components/extensions/TaskBoardPanel'
import type {
  EffectivePolicy,
  LinkedTask,
  PolicyValidationError,
  PolicyVersionEntry,
  RecurrenceEvidenceItem,
  VerificationResult,
} from '../components/extensions/types'

const policy: EffectivePolicy = {
  department_id: 'D01', assignee: 'Officer Example', due_at: '2026-12-30', sla_days: 3,
  escalation_hours: 0, requires_human_review: true, identity_hiding: false, sensitive: false,
  evidence_mode: 'demo', missing_fields: ['count'], invalid_fields: [],
  field_definitions: [{ key: 'available', type: 'boolean', label: 'Photo available?' },
    { key: 'count', type: 'number', label: 'Photo count' }],
}
const record = { grievance_id: 'GG-1', category_id: 'C01', submission_date: '2026-12-27',
  is_sensitive: false, identity_hiding_required: false, location: { taluka: 'Example town' } }
const result: VerificationResult = { matched_signals: ['exact_sha256_reuse'], differences: ['reported_locations_over_100m_apart'],
  uncertainty_flags: ['missing_or_invalid_capture_timestamp'], outcome: 'request_more_evidence' }

describe('evidence extension UI', () => {
  it('preserves false, zero, and other answers across policy revalidation', () => {
    const onChange = vi.fn()
    const { rerender } = render(<PolicyFields policy={policy} answers_json={{ count: 0 }} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Photo available?'), { target: { value: 'false' } })
    const answers = onChange.mock.lastCall![0]
    expect(answers).toEqual({ count: 0, available: false })
    rerender(<PolicyFields policy={{ ...policy, missing_fields: [], invalid_fields: ['count'] }}
      answers_json={answers} onChange={onChange} />)
    expect(screen.getByLabelText('Photo available?')).toHaveValue('false')
    expect(screen.getByLabelText('Photo count')).toHaveAccessibleDescription('Check this answer.')
    fireEvent.change(screen.getByLabelText('Photo count'), { target: { value: '2' } })
    expect(onChange).toHaveBeenLastCalledWith({ count: 2, available: false })
  })

  it('renders server deadlines, original submission date, signals and advisory outcome', () => {
    render(<EvidenceReview {...{ policy, record, result }} />)
    for (const label of ['2026-12-30', 'Identical image bytes', 'Reported locations are over 100 metres apart',
      'Capture timestamp missing or invalid', 'Request more evidence']) expect(screen.getByText(label)).toBeVisible()
    expect(screen.getByText(/Submitted 2026-12-27/)).toBeVisible()
  })

  it.each(['sensitive', 'identity_hiding', 'is_sensitive', 'identity_hiding_required', 'live'])(
    'withholds signals for %s', flag => {
      render(<EvidenceReview policy={{ ...policy, [flag]: true, evidence_mode: flag === 'live' ? 'live' : 'demo' }}
        record={{ ...record, [flag]: true }} result={result} />)
      expect(screen.getByText(/comparison withheld/)).toBeVisible()
      expect(screen.queryByText('Identical image bytes')).toBeNull()
      if (flag !== 'live') expect(screen.queryByText('Example town')).toBeNull()
    })

  it('keeps raw text and actor identifiers out of public audit traces', () => {
    const { container } = render(<PublicEvidenceTrace observability={{ audit_timeline: [{
      event_id: 'private-id', event_type: 'private-event', actor_type: 'citizen', actor_id: 'private-user',
      reasoning_summary: 'private-input', timestamp: '2026-12-27T08:00:00Z',
    }] }} />)
    expect(screen.getByText(/Case activity/)).toBeVisible()
    expect(container.innerHTML).not.toContain('private-')
  })
})

describe('TaskBoardPanel', () => {
  const sampleTasks: LinkedTask[] = [
    {
      task_id: 'TSK-101',
      title: 'Inspect water main valve',
      owner: 'Field Engineer A',
      deadline: '2026-12-30T10:00:00Z',
      required: true,
      depends_on: [],
      status: 'in_progress',
      can_run_in_parallel: true,
    },
    {
      task_id: 'TSK-102',
      title: 'Publish pressure test report',
      owner: 'QA Officer B',
      deadline: '2026-12-31T10:00:00Z',
      required: true,
      depends_on: ['TSK-101'],
      status: 'blocked',
      blocked_by: ['TSK-101'],
    },
  ]

  it('shows parent resolution blocked when any required task is incomplete', () => {
    render(<TaskBoardPanel grievance_id="GG-101" tasks={sampleTasks} />)
    expect(screen.getByText(/Parent resolution blocked/i)).toBeVisible()
    expect(screen.getByText(/2 required tasks are still incomplete/i)).toBeVisible()
  })

  it('shows ready for review when all required tasks are completed', () => {
    const completedTasks: LinkedTask[] = [
      { ...sampleTasks[0], status: 'completed' },
      { ...sampleTasks[1], status: 'completed', blocked_by: [] },
      {
        task_id: 'TSK-103',
        title: 'Optional photo archive',
        owner: 'Clerk C',
        deadline: null,
        required: false,
        depends_on: [],
        status: 'pending',
      },
    ]
    render(<TaskBoardPanel grievance_id="GG-101" tasks={completedTasks} />)
    expect(screen.getByText(/Ready for review/i)).toBeVisible()
  })

  it('distinguishes parallel tasks and blocked tasks with dependency IDs', () => {
    render(<TaskBoardPanel grievance_id="GG-101" tasks={sampleTasks} />)
    expect(screen.getByText('Parallel')).toBeVisible()
    expect(screen.getByText('Blocked')).toBeVisible()
    expect(screen.getByText('In Progress')).toBeVisible()
    expect(screen.getByText(/Blocked by:/)).toBeVisible()
    expect(screen.getAllByText(/TSK-101/).length).toBeGreaterThanOrEqual(2)
  })

  it('renders loading, error with working Retry button, and empty states', () => {
    const onRetry = vi.fn()
    const { rerender } = render(
      <TaskBoardPanel grievance_id="GG-101" tasks={[]} loading />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(/Loading linked tasks/i)

    rerender(
      <TaskBoardPanel
        grievance_id="GG-101"
        tasks={[]}
        error="Failed to load tasks"
        onRetry={onRetry}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load tasks')
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(<TaskBoardPanel grievance_id="GG-101" tasks={[]} />)
    expect(screen.getByText(/No linked tasks for GG-101/i)).toBeVisible()
  })
})

describe('PolicyVersionPreview', () => {
  const sampleVersions: PolicyVersionEntry[] = [
    {
      version: 'v1.0',
      label: 'Initial Policy',
      status: 'archived',
      activated_at: '2026-01-10',
      notes: 'Preserved V1 baseline',
      policy_summary: {
        department_id: 'D01',
        assignee: 'Officer One',
        sla_days: 5,
        due_at: '2026-12-31',
        requires_human_review: true,
        identity_hiding: false,
        sensitive: false,
        evidence_mode: 'demo',
        escalation_hours: 12,
      },
    },
    {
      version: 'v2.0',
      label: 'Current Policy',
      status: 'active',
      activated_at: '2026-06-01',
      policy_summary: {
        department_id: 'D01',
        assignee: 'Officer Two',
        sla_days: 3,
        due_at: '2026-12-30',
        requires_human_review: true,
        identity_hiding: false,
        sensitive: false,
        evidence_mode: 'demo',
        escalation_hours: 6,
      },
    },
    {
      version: 'v2.1',
      label: 'Tighter SLA Draft',
      status: 'staged',
      policy_summary: {
        department_id: 'D02',
        assignee: 'Officer Three',
        sla_days: 2,
        due_at: '2026-12-29',
        requires_human_review: true,
        identity_hiding: true,
        sensitive: true,
        evidence_mode: 'synthetic',
        escalation_hours: 4,
      },
    },
    {
      version: 'v2.0-rc1',
      label: 'Bad Import',
      status: 'rejected',
      policy_summary: {
        department_id: 'D01',
        assignee: null,
        sla_days: 3,
        due_at: null,
        requires_human_review: false,
        identity_hiding: false,
        sensitive: false,
        evidence_mode: 'disabled',
        escalation_hours: 0,
      },
    },
  ]

  it('renders version history badges for active, archived, staged, and rejected', () => {
    render(
      <PolicyVersionPreview
        active_version="v2.0"
        versions={sampleVersions}
        preview_policy={sampleVersions[2].policy_summary}
      />,
    )
    expect(screen.getByText('Active')).toBeVisible()
    expect(screen.getByText('Archived')).toBeVisible()
    expect(screen.getByText('Staged')).toBeVisible()
    expect(screen.getByText('Rejected')).toBeVisible()
    expect(screen.getByText('v1.0')).toBeVisible()
  })

  it('renders active vs preview effective policy summary fields', () => {
    render(
      <PolicyVersionPreview
        active_version="v2.0"
        versions={sampleVersions}
        preview_policy={sampleVersions[2].policy_summary}
      />,
    )
    expect(screen.getByText('sla_days')).toBeVisible()
    expect(screen.getByText('due_at')).toBeVisible()
    expect(screen.getByText('evidence_mode')).toBeVisible()
    expect(screen.getByText('escalation_hours')).toBeVisible()
    expect(screen.getByText('2026-12-30')).toBeVisible()
    expect(screen.getByText('2026-12-29')).toBeVisible()
    expect(screen.getByText('synthetic')).toBeVisible()
  })

  it('shows validation errors table and disables Activate when errors exist', () => {
    const errors: PolicyValidationError[] = [
      { file: 'sla_rules.csv', row: 4, cause: 'sla_days must be positive' },
    ]
    const onActivate = vi.fn()
    render(
      <PolicyVersionPreview
        active_version="v2.0"
        versions={[sampleVersions[2]]}
        validation_errors={errors}
        can_activate
        onActivate={onActivate}
      />,
    )
    expect(screen.getByText('File')).toBeVisible()
    expect(screen.getByText('Row')).toBeVisible()
    expect(screen.getByText('Cause')).toBeVisible()
    expect(screen.getByText('sla_rules.csv')).toBeVisible()
    expect(screen.getByText('4')).toBeVisible()
    expect(screen.getByText('sla_days must be positive')).toBeVisible()

    const activateBtn = screen.getByRole('button', { name: /Activate/i })
    expect(activateBtn).toBeDisabled()
    fireEvent.click(activateBtn)
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('calls onPreview and onActivate when allowed and valid', () => {
    const onPreview = vi.fn()
    const onActivate = vi.fn()
    render(
      <PolicyVersionPreview
        active_version="v2.0"
        versions={[sampleVersions[2]]}
        can_activate
        onPreview={onPreview}
        onActivate={onActivate}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }))
    expect(onPreview).toHaveBeenCalledWith(sampleVersions[2])

    fireEvent.click(screen.getByRole('button', { name: /Activate/i }))
    expect(onActivate).toHaveBeenCalledWith(sampleVersions[2])
  })

  it('renders loading, error with Retry, and empty states', () => {
    const onRetry = vi.fn()
    const { rerender } = render(<PolicyVersionPreview versions={[]} loading />)
    expect(screen.getByRole('status')).toHaveTextContent(/Loading policy versions/i)

    rerender(
      <PolicyVersionPreview
        versions={[]}
        error="Could not fetch policy versions"
        onRetry={onRetry}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Could not fetch policy versions')
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(<PolicyVersionPreview versions={[]} />)
    expect(screen.getByText(/No policy versions available/i)).toBeVisible()
  })
})

describe('RecurrenceEvidencePanel', () => {
  const sampleItems: RecurrenceEvidenceItem[] = [
    {
      case_id: 'GG-201',
      incident_id: 'INC-88',
      classification: 'same_incident_duplicate',
      locality: 'Nanded North',
      reported_date: '2026-12-26',
      summary_redacted: 'Concurrent report of main water pipe leak near market.',
      uncertainties: ['Exact meter reading missing'],
      proposed_inspection: 'Verify valve isolation during joint visit',
      reporter_label: 'Citizen Alpha',
    },
    {
      case_id: 'GG-150',
      incident_id: 'INC-42',
      classification: 'post_repair_recurrence',
      locality: 'Nanded South',
      reported_date: '2026-12-28',
      prior_resolution_date: '2026-11-15',
      summary_redacted: 'Leak reported again after previous closure record.',
      uncertainties: ['Prior repair photo timestamp unavailable'],
      proposed_inspection: 'Inspect replacement joint integrity',
      reporter_label: 'Citizen Beta',
    },
  ]

  it('separates same-incident duplicates from post-repair recurrence with prior resolution date', () => {
    render(<RecurrenceEvidencePanel grievance_id="GG-300" items={sampleItems} />)
    expect(screen.getByRole('region', { name: 'Same-Incident Duplicates' })).toBeVisible()
    expect(screen.getByRole('region', { name: 'Post-Repair Recurrence' })).toBeVisible()
    expect(screen.getByText(/Prior resolution: 2026-11-15/)).toBeVisible()
  })

  it('shows cited case IDs, locality, uncertainties, and calls onProposeInspection', () => {
    const onProposeInspection = vi.fn()
    render(
      <RecurrenceEvidencePanel
        grievance_id="GG-300"
        items={sampleItems}
        onProposeInspection={onProposeInspection}
      />,
    )
    expect(screen.getByText('GG-201')).toBeVisible()
    expect(screen.getByText('GG-150')).toBeVisible()
    expect(screen.getByText('Nanded North')).toBeVisible()
    expect(screen.getByText('Exact meter reading missing')).toBeVisible()

    const buttons = screen.getAllByRole('button', { name: /Propose Inspection/i })
    fireEvent.click(buttons[0])
    expect(onProposeInspection).toHaveBeenCalledWith(sampleItems[0])
  })

  it('redacts reporter details when identity_hiding_required or is_sensitive is true', () => {
    const { rerender } = render(
      <RecurrenceEvidencePanel
        grievance_id="GG-300"
        items={sampleItems}
        identity_hiding_required
      />,
    )
    expect(screen.queryByText(/Citizen Alpha/)).toBeNull()
    expect(screen.queryByText(/Citizen Beta/)).toBeNull()
    expect(screen.getByText(/Identity protection active/i)).toBeVisible()

    rerender(
      <RecurrenceEvidencePanel
        grievance_id="GG-300"
        items={sampleItems}
        is_sensitive
      />,
    )
    expect(screen.queryByText(/Citizen Alpha/)).toBeNull()
    expect(screen.queryByText(/Citizen Beta/)).toBeNull()
  })

  it('renders loading, error with Retry, and empty states', () => {
    const onRetry = vi.fn()
    const { rerender } = render(
      <RecurrenceEvidencePanel grievance_id="GG-300" items={[]} loading />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(/Loading recurrence evidence/i)

    rerender(
      <RecurrenceEvidencePanel
        grievance_id="GG-300"
        items={[]}
        error="Failed to fetch recurrence evidence"
        onRetry={onRetry}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to fetch recurrence evidence')
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(<RecurrenceEvidencePanel grievance_id="GG-300" items={[]} />)
    expect(screen.getByText(/No duplicate or recurrence evidence linked to GG-300/i)).toBeVisible()
  })
})
