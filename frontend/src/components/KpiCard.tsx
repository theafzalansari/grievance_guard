import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from './Card'

interface KpiCardProps {
  label: string
  value: ReactNode
  caption: string
  delta?: string
  icon: LucideIcon
}

export function KpiCard({ label, value, caption, delta, icon: Icon }: KpiCardProps) {
  const labelKey = label.trim().toLowerCase()
  const accent =
    labelKey === 'on track' || labelKey === 'resolved'
      ? { color: 'var(--status-green-text)', background: 'var(--status-green-bg)' }
      : labelKey === 'at risk' || labelKey === 'pending review'
        ? { color: 'var(--status-amber-text)', background: 'var(--status-amber-bg)' }
        : labelKey === 'breached' || labelKey === 'overdue (breached)'
          ? { color: 'var(--status-red-text)', background: 'var(--status-red-bg)' }
          : { color: 'var(--color-ink)', background: 'var(--color-surface-soft)' }

  return (
    <Card className="flex h-full flex-col justify-between hover:shadow-[var(--shadow-sm)]">
      <div className="flex min-h-[2.5rem] items-start justify-between gap-3">
        <p className="type-body-sm m-0 min-w-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
          {label}
        </p>
        <span
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}
        >
          <Icon
            size={16}
            strokeWidth={1.85}
            aria-hidden="true"
            style={{ color: 'var(--color-primary)' }}
          />
        </span>
      </div>

      <p
        className="type-heading-xl m-0"
        style={{
          marginTop: 'var(--space-xs)',
          marginBottom: 'var(--space-xxs)',
          color: 'var(--color-ink)',
          fontWeight: 700,
        }}
      >
        {value}
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-2">
        <p className="type-body-xs m-0 min-w-0 flex-1" style={{ color: 'var(--color-muted)' }}>
          {caption}
        </p>
        {delta && (
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
            style={{ color: accent.color, backgroundColor: accent.background }}
          >
            {delta}
          </span>
        )}
      </div>
    </Card>
  )
}
