import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] px-6 py-10 text-center flex flex-col items-center">
      <div
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-full"
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-hairline)',
          color: 'var(--color-primary)',
        }}
      >
        <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
      </div>
      <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
        {title}
      </p>
      {description && (
        <p
          className="type-body-sm m-0 mt-1.5"
          style={{ color: 'var(--color-muted)', maxWidth: '440px' }}
        >
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
