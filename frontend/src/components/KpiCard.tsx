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
      ? { color: 'var(--color-success, #047857)', background: 'rgba(16, 185, 129, 0.10)' }
      : labelKey === 'at risk'
        ? { color: 'var(--color-warning, #b45309)', background: 'rgba(245, 158, 11, 0.12)' }
        : labelKey === 'breached'
          ? { color: 'var(--color-danger, #b91c1c)', background: 'rgba(239, 68, 68, 0.10)' }
          : { color: 'var(--color-body)', background: 'var(--color-canvas)' }

  return (
    <Card className="flex h-full flex-col justify-between">
      <div className="flex min-h-[2.5rem] items-start justify-between gap-3">
        <p className="type-body-sm m-0 min-w-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
          {label}
        </p>
        <Icon
          size={18}
          strokeWidth={1.75}
          aria-hidden="true"
          style={{ color: 'var(--color-primary)', flexShrink: 0 }}
        />
      </div>

      <p
        className="type-heading-xl m-0"
        style={{
          marginTop: 'var(--space-xs)',
          marginBottom: 'var(--space-xxs)',
          color: 'var(--color-ink)',
        }}
      >
        {value}
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-2">
        <p className="type-body-xs m-0 min-w-0 flex-1" style={{ color: 'var(--color-muted)' }}>
          {caption}
        </p>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
          style={{ color: accent.color, backgroundColor: accent.background }}
        >
          {delta}
        </span>
      </div>
    </Card>
  )
}
