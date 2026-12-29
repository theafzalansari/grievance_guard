import type { ReactNode } from 'react'

interface PortalHeaderProps {
  eyebrow: string
  title: string
  subtitle: string
  children: ReactNode
}

export function PortalHeader({ eyebrow, title, subtitle, children }: PortalHeaderProps) {
  return (
    <section aria-labelledby="welcome-heading" className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-[1_1_22rem]">
        <p className="m-0 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-primary)]">
          {eyebrow}
        </p>
        <h2 id="welcome-heading" className="type-heading-xl m-0">{title}</h2>
        <p className="type-body-sm m-0 mt-1 text-[var(--color-muted)]">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}
