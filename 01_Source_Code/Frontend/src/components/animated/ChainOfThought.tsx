import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

export type ChainOfThoughtStepStatus = 'complete' | 'active' | 'pending'

export interface ChainOfThoughtStep {
  id: string
  title: string
  badge?: ReactNode
  summary?: string
  detail?: ReactNode
  status?: ChainOfThoughtStepStatus
}

export interface ChainOfThoughtProps {
  title?: string
  steps: ChainOfThoughtStep[]
  defaultOpen?: boolean
  defaultExpandedSteps?: string[] | 'all'
  className?: string
}

export function ChainOfThought({
  title,
  steps,
  defaultOpen = true,
  defaultExpandedSteps = 'all',
  className,
}: ChainOfThoughtProps) {
  const baseId = useId()
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const [expandedStepIds, setExpandedStepIds] = useState<Set<string>>(() => {
    if (defaultExpandedSteps === 'all') {
      return new Set(steps.map((s) => s.id))
    }
    return new Set(defaultExpandedSteps)
  })

  const toggleStep = (id: string) => {
    setExpandedStepIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const timelinePanelId = `${baseId}-timeline`

  const renderTimeline = () => (
    <ol className="relative m-0 list-none p-0 flex flex-col gap-3">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1
        const hasDetail = Boolean(step.detail)
        const isStepExpanded = expandedStepIds.has(step.id)
        const status: ChainOfThoughtStepStatus = step.status ?? 'complete'
        const stepPanelId = `${baseId}-step-${index}`

        const markerClasses =
          status === 'active' || status === 'complete'
            ? 'bg-[var(--color-primary-soft)] border-[var(--color-primary-border)] text-[var(--color-primary)]'
            : 'bg-transparent border-[var(--color-hairline)] text-[var(--color-muted)]'

        return (
          <li key={step.id} className="relative pl-7">
            {/* Vertical hairline rail */}
            {!isLast && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-[9px] top-5 bottom-[-14px] w-px bg-[var(--color-hairline)]"
              />
            )}

            {/* Step marker */}
            <span
              aria-hidden="true"
              className={`absolute left-0 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[10px] font-semibold leading-none ${markerClasses}`}
            >
              {index + 1}
            </span>

            <div
              className="rounded-lg border p-2.5"
              style={{
                backgroundColor: 'var(--color-canvas)',
                borderColor: 'var(--color-hairline)',
              }}
            >
              {hasDetail ? (
                <button
                  type="button"
                  aria-expanded={isStepExpanded}
                  aria-controls={stepPanelId}
                  onClick={() => toggleStep(step.id)}
                  className="flex w-full items-center justify-between gap-2 bg-transparent border-0 p-0 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <span className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className="type-body-xs font-semibold"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {step.title}
                    </span>
                    {step.badge}
                  </span>
                  <ChevronDown
                    size={14}
                    strokeWidth={1.8}
                    aria-hidden="true"
                    className={`shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
                      isStepExpanded ? 'rotate-180' : 'rotate-0'
                    }`}
                    style={{ color: 'var(--color-muted)' }}
                  />
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className="type-body-xs font-semibold"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {step.title}
                    </span>
                    {step.badge}
                  </span>
                </div>
              )}

              {step.summary && (
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                  {step.summary}
                </p>
              )}

              {hasDetail && (
                <div
                  id={stepPanelId}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
                    isStepExpanded ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0'
                  }`}
                  aria-hidden={!isStepExpanded}
                >
                  <div className="overflow-hidden">{step.detail}</div>
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )

  return (
    <div
      data-chain-of-thought="true"
      className={className ? `flex flex-col gap-2.5 ${className}` : 'flex flex-col gap-2.5'}
    >
      {title && (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={timelinePanelId}
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            backgroundColor: 'var(--color-canvas)',
            borderColor: 'var(--color-hairline)',
          }}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--color-primary)] border border-[var(--color-primary-border)]"
            />
            <span className="type-body-xs font-semibold truncate" style={{ color: 'var(--color-ink)' }}>
              {title}
            </span>
          </span>
          <ChevronDown
            size={14}
            strokeWidth={1.8}
            aria-hidden="true"
            className={`shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
              isOpen ? 'rotate-180' : 'rotate-0'
            }`}
            style={{ color: 'var(--color-muted)' }}
          />
        </button>
      )}

      {title ? (
        <div
          id={timelinePanelId}
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
            isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
          aria-hidden={!isOpen}
        >
          <div className="overflow-hidden pt-0.5">{renderTimeline()}</div>
        </div>
      ) : (
        renderTimeline()
      )}
    </div>
  )
}

export default ChainOfThought
