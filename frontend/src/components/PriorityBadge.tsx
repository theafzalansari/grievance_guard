export interface PriorityBadgeProps {
  priority?: string | null
  showDot?: boolean
  className?: string
  label?: string
}

const critical = { classes: 'bg-red-50', dot: 'bg-red-500', tone: 'red' }
const high = { classes: 'bg-orange-50', dot: 'bg-orange-500', tone: 'primary' }
const medium = { classes: 'bg-amber-50', dot: 'bg-amber-500', tone: 'amber' }
const low = { classes: 'bg-emerald-50', dot: 'bg-emerald-500', tone: 'green' }

const PRIORITY_STYLES: Record<string, typeof critical> = {
  critical, urgent: critical, p1: critical,
  high, p2: high,
  medium, normal: medium, p3: medium,
  low, p4: low,
}

export function PriorityBadge({ priority, showDot = true, className, label }: PriorityBadgeProps) {
  const normalized = priority?.trim().toLowerCase() ?? ''
  const style = PRIORITY_STYLES[normalized]

  return (
    <span
      style={style && {
        backgroundColor: style.tone === 'primary' ? 'var(--color-primary-soft)' : `var(--status-${style.tone}-bg)`,
        borderColor: style.tone === 'primary' ? 'var(--color-primary-border)' : `var(--status-${style.tone}-border)`,
        color: style.tone === 'primary' ? 'var(--color-primary)' : `var(--status-${style.tone}-text)`,
      }}
      className={[
        'rounded-full border px-2.5 py-0.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap',
        style?.classes ?? 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-hairline)]',
        className,
      ].filter(Boolean).join(' ')}
    >
      {showDot && (
        <span
          aria-hidden="true"
          style={style ? { backgroundColor: 'currentColor' } : undefined}
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${style?.dot ?? 'bg-[var(--color-muted)]'}`}
        />
      )}
      {label ?? (priority?.trim() || 'Unknown')}
    </span>
  )
}

