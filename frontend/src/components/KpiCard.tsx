import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from './Card'

interface KpiCardProps {
  label: string
  value: ReactNode
  caption?: string
  tone?: 'green' | 'amber' | 'red' | 'neutral'
  delta?: string
  icon: LucideIcon
}

export function KpiCard({ label, value, caption, delta, tone, icon: Icon }: KpiCardProps) {
  const dot = tone ?? ({
    'On Track': 'green',
    Resolved: 'green',
    'At Risk': 'amber',
    'SLA At Risk': 'amber',
    Pending: 'amber',
    Breached: 'red',
    Overdue: 'red',
    'Overdue (Breached)': 'red',
  }[label] ?? 'neutral')

  return (
    <Card className="flex h-full min-w-0 flex-col gap-3 tabular-nums" style={{ padding: 'clamp(14px, 1.5vw, 22px)' }}>
      <div className="flex items-center justify-between gap-2 text-[var(--color-muted)]">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium leading-snug">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: `var(--status-${dot}-text)` }} />
          {label}
        </span>
        <Icon className="hidden shrink-0 sm:block" size={16} strokeWidth={1.7} aria-hidden="true" />
      </div>
      <p className="m-0 text-[clamp(1.45rem,2.3vw,1.875rem)] font-semibold tracking-tight text-[var(--color-ink)]">{value}</p>
      {(caption || delta) && (
        <div className="type-body-xs mt-auto flex flex-wrap items-center justify-between gap-1 text-[var(--color-muted)]">
          {caption}
          {delta && <span className="rounded-full bg-[var(--color-canvas)] px-2 py-0.5">{delta}</span>}
        </div>
      )}
    </Card>
  )
}
