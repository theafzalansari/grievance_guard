import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import type { ReactNode } from 'react'

export type AlertBannerTone = 'success' | 'warning' | 'danger' | 'info'

export interface AlertBannerProps {
  tone?: AlertBannerTone
  title?: string
  message: string
  action?: ReactNode
}

const TONE_KEY: Record<AlertBannerTone, 'green' | 'amber' | 'red' | 'blue'> = {
  success: 'green',
  warning: 'amber',
  danger: 'red',
  info: 'blue',
}

export function AlertBanner({ tone = 'info', title, message, action }: AlertBannerProps) {
  const token = TONE_KEY[tone]
  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'warning' || tone === 'danger' ? AlertTriangle : Info

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
      style={{
        backgroundColor: `var(--status-${token}-bg)`,
        border: `1px solid var(--status-${token}-border)`,
        color: `var(--status-${token}-text)`,
      }}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          {title && (
            <p className="type-body-xs m-0 font-semibold">{title}</p>
          )}
          <p className="type-body-xs m-0">{message}</p>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
