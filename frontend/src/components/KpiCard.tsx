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
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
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

      <div className="flex items-center justify-between gap-2">
        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
          {caption}
        </p>
        <span
          className="type-body-xs shrink-0"
          style={{ color: 'var(--color-body)', fontWeight: 600 }}
        >
          {delta}
        </span>
      </div>
    </Card>
  )
}
