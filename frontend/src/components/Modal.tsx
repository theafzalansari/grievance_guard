import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  ariaLabel?: string
  maxWidth?: string
  children: ReactNode
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  ariaLabel,
  maxWidth = '720px',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{
        backgroundColor: 'rgba(29, 29, 31, 0.48)',
        backdropFilter: 'blur(4px)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        className="w-full overflow-hidden flex flex-col"
        style={{
          maxWidth,
          maxHeight: '88vh',
          backgroundColor: 'var(--color-canvas)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--radius-sm)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)',
        }}
      >
        <div
          className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderBottom: '1px solid var(--color-hairline)',
          }}
        >
          <div className="min-w-0">
            <h3 className="type-heading-sm m-0 truncate">{title}</h3>
            {subtitle && (
              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex items-center justify-center cursor-pointer shrink-0"
            style={{
              minWidth: '36px',
              minHeight: '36px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-hairline)',
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-ink)',
            }}
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  )
}
