export interface PriorityBadgeProps {
  priority?: string | null
  showDot?: boolean
  className?: string
  label?: string
}

const PRIORITY_STYLES: Record<string, { classes: string; dot: string }> = {
  critical: { classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60', dot: 'bg-red-500' },
  urgent: { classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60', dot: 'bg-red-500' },
  p1: { classes: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60', dot: 'bg-red-500' },
  high: { classes: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60', dot: 'bg-orange-500' },
  p2: { classes: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60', dot: 'bg-orange-500' },
  medium: { classes: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60', dot: 'bg-amber-500' },
  normal: { classes: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60', dot: 'bg-amber-500' },
  p3: { classes: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60', dot: 'bg-amber-500' },
  low: { classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60', dot: 'bg-emerald-500' },
  p4: { classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60', dot: 'bg-emerald-500' },
}

export function PriorityBadge({ priority, showDot = true, className, label }: PriorityBadgeProps) {
  const normalized = priority?.trim().toLowerCase() ?? ''
  const style = PRIORITY_STYLES[normalized]

  return (
    <span
      className={[
        'rounded-full border px-2.5 py-0.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap',
        style?.classes ?? 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-hairline)]',
        className,
      ].filter(Boolean).join(' ')}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${style?.dot ?? 'bg-[var(--color-muted)]'}`}
        />
      )}
      {label ?? (priority?.trim() || 'Unknown')}
    </span>
  )
}

