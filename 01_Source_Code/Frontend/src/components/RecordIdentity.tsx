import { FileText, MapPin } from 'lucide-react'
import type { ReactNode } from 'react'

interface RecordIdentityProps {
  title: string
  meta?: ReactNode
  kind?: 'person' | 'incident' | 'case'
}

export function RecordIdentity({ title, meta, kind = 'case' }: RecordIdentityProps) {
  const Icon = kind === 'incident' ? MapPin : FileText
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--color-hairline)] bg-[var(--color-canvas)] text-xs font-semibold text-[var(--color-muted)]">
        {kind === 'person' ? title.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() : <Icon size={16} strokeWidth={1.65} />}
      </span>
      <div className="min-w-0">
        <p className="m-0 truncate text-sm font-semibold text-[var(--color-ink)]" title={title}>{title}</p>
        {meta && <div className="type-body-xs mt-1 text-[var(--color-muted)]">{meta}</div>}
      </div>
    </div>
  )
}
