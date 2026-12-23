import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ChainOfThought } from '../components/animated'

describe('ChainOfThought', () => {
  const sampleSteps = [
    {
      id: 'intake',
      title: 'AI Intake Analysis',
      summary: 'Detected Marathi complaint text',
      detail: <p>Normalized text and extracted category Water Supply.</p>,
      status: 'complete' as const,
    },
    {
      id: 'policy',
      title: 'Deterministic Policy Guard',
      detail: <p>Applied rule POL-WATER-01 with 48h SLA.</p>,
      status: 'active' as const,
    },
  ]

  it('toggles outer timeline visibility with accessible aria-expanded button', () => {
    render(<ChainOfThought title="Reasoning timeline" steps={sampleSteps} defaultOpen={false} />)

    const toggle = screen.getByRole('button', { name: /Reasoning timeline/i })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('AI Intake Analysis')).toBeTruthy()
  })

  it('expands and collapses individual step details via keyboard-accessible buttons', () => {
    render(<ChainOfThought steps={sampleSteps} defaultExpandedSteps={['intake']} />)

    const intakeBtn = screen.getByRole('button', { name: /AI Intake Analysis/i })
    const policyBtn = screen.getByRole('button', { name: /Deterministic Policy Guard/i })

    expect(intakeBtn.getAttribute('aria-expanded')).toBe('true')
    expect(policyBtn.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(policyBtn)
    expect(policyBtn.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Applied rule POL-WATER-01 with 48h SLA.')).toBeTruthy()

    fireEvent.click(intakeBtn)
    expect(intakeBtn.getAttribute('aria-expanded')).toBe('false')
  })
})
