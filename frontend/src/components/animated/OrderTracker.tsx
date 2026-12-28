import { Check } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

export interface OrderTrackerStep {
  id: string
  label: string
  description?: string
}

export interface OrderTrackerProps {
  steps: OrderTrackerStep[]
  /** Index of the stage currently in progress. A value past the last step marks every stage complete. */
  currentStepIndex: number
  trackingId?: string
  className?: string
  ariaLabel?: string
}

const BADGE =
  'relative z-10 h-6 w-6 shrink-0 rounded-full inline-flex items-center justify-center leading-none'

const TRACKER_CSS = `
@keyframes gg-order-tracker-pulse {
  0% { box-shadow: 0 0 0 0 rgba(217, 195, 155, 0.55); }
  70% { box-shadow: 0 0 0 6px rgba(217, 195, 155, 0); }
  100% { box-shadow: 0 0 0 0 rgba(217, 195, 155, 0); }
}
.gg-order-tracker-pulse {
  animation: gg-order-tracker-pulse 1.8s ease-out infinite;
}
.gg-order-tracker-line {
  transform-origin: top center;
  transition: transform 700ms cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  .gg-order-tracker-pulse {
    animation: none;
    box-shadow: 0 0 0 3px rgba(217, 195, 155, 0.45);
  }
  .gg-order-tracker-line {
    transition: none;
  }
}
`

/** Citizen redressal stages, in pipeline order. */
export const GRIEVANCE_TRACKER_STEPS: OrderTrackerStep[] = [
  { id: 'submitted', label: 'Submitted', description: 'Your complaint is on record.' },
  { id: 'triaged', label: 'Triaged', description: 'Routed to the responsible department.' },
  { id: 'in_review', label: 'In review', description: 'Officers are working on the case.' },
  { id: 'confirmation', label: 'Confirmation', description: 'Waiting for you to confirm the outcome.' },
  { id: 'resolved', label: 'Resolved', description: 'A resolution has been recorded.' },
  { id: 'closed', label: 'Closed', description: 'This grievance is complete.' },
]

const STATUS_INDEX: Record<string, number> = {
  submitted: 0,
  triaged: 1,
  in_review: 2,
  escalated: 2,
  reopened: 2,
  pending_citizen_confirmation: 3,
  resolved: 4,
  closed: GRIEVANCE_TRACKER_STEPS.length,
}

export function trackerStateForStatus(status: string): {
  steps: OrderTrackerStep[]
  currentStepIndex: number
} {
  const normalized = status.trim().toLowerCase()
  const currentStepIndex = STATUS_INDEX[normalized] ?? 0
  const steps = GRIEVANCE_TRACKER_STEPS.map((step, index) => {
    if (index !== currentStepIndex) return step
    if (normalized === 'escalated') {
      return { ...step, description: 'Escalated for senior officer review.' }
    }
    if (normalized === 'reopened') {
      return { ...step, description: 'Reopened and back under review.' }
    }
    return step
  })
  return { steps, currentStepIndex }
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function OrderTracker({
  steps,
  currentStepIndex,
  className,
  ariaLabel = 'Redressal progress',
}: OrderTrackerProps) {
  const headingId = useId()
  const [grown, setGrown] = useState(prefersReducedMotion)

  useEffect(() => {
    if (prefersReducedMotion()) {
      setGrown(true)
      return
    }
    setGrown(false)
    const frame = requestAnimationFrame(() => setGrown(true))
    return () => cancelAnimationFrame(frame)
  }, [currentStepIndex, steps.length])

  return (
    <div className={className}>
      <style>{TRACKER_CSS}</style>
      <p
        id={headingId}
        className="type-body-xs m-0 mb-3"
        style={{ color: 'var(--color-muted)', fontWeight: 600 }}
      >
        {ariaLabel}
      </p>
      <ol aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
        {steps.map((step, index) => {
          const isCompleted = index < currentStepIndex
          const isActive = index === currentStepIndex
          const isLast = index === steps.length - 1
          const lineFilled = grown && isCompleted

          return (
            <li
              key={step.id}
              aria-current={isActive ? 'step' : undefined}
              className={`relative flex items-start gap-3 ${isLast ? '' : 'pb-5'}`}
            >
              {!isLast && (
                <span
                  aria-hidden="true"
                  className="absolute top-6 bottom-0 left-3 w-px -translate-x-1/2"
                >
                  <span className="absolute inset-0 bg-[#e6e0d4] dark:bg-[#262626]" />
                  <span
                    className="gg-order-tracker-line absolute inset-x-0 top-0 h-full bg-[#d9c39b]"
                    style={{ transform: lineFilled ? 'scaleY(1)' : 'scaleY(0)' }}
                  />
                </span>
              )}

              {isCompleted ? (
                <span className={`${BADGE} bg-[#09090b] text-[#fafafa] dark:bg-[#fafafa] dark:text-[#09090b]`}>
                  <Check size={12} strokeWidth={2.5} aria-hidden="true" className="block" />
                </span>
              ) : isActive ? (
                <span
                  className={`${BADGE} gg-order-tracker-pulse border border-[#d9c39b] bg-[#f0e2c8] text-[11px] font-semibold text-[#09090b]`}
                >
                  {index + 1}
                </span>
              ) : (
                <span
                  className={`${BADGE} bg-[#e6e0d4] text-[11px] font-semibold text-[#6b6860] dark:bg-[#262626] dark:text-[#fafafa]`}
                >
                  {index + 1}
                </span>
              )}

              <div className="min-w-0 pt-0.5">
                <p
                  className="type-body-sm m-0"
                  style={{
                    color: isCompleted || isActive ? 'var(--color-ink)' : 'var(--color-muted)',
                    fontWeight: 600,
                  }}
                >
                  {step.label}
                </p>
                {step.description && (
                  <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-body)' }}>
                    {step.description}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default OrderTracker
