import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  ariaLabel?: string
  drawer?: boolean
  maxWidth?: string
  children: ReactNode
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  ariaLabel,
  drawer = false,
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

  const modalContent = (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
      className={`gg-portal fixed inset-0 z-[100] flex items-center p-3 tabular-nums sm:p-5 ${drawer ? 'justify-end' : 'justify-center'}`}
      style={{
        backgroundColor: 'var(--color-overlay)',
        backdropFilter: 'blur(4px)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        className="gg-animate-enter min-w-0 w-full overflow-hidden flex flex-col rounded-2xl border border-[var(--color-hairline)]"
        style={{
          maxWidth: drawer ? '800px' : maxWidth,
          height: drawer ? '100%' : undefined,
          maxHeight: 'calc(100dvh - 2.5rem)',
          backgroundColor: 'var(--color-canvas)',
          border: '1px solid var(--color-hairline-strong)',
        }}
      >
        <div
          className="flex max-h-[30dvh] shrink-0 overflow-y-auto items-start justify-between gap-4 px-5 py-4 sm:px-6"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderBottom: '1px solid var(--color-hairline)',
          }}
        >
          <div className="min-w-0">
            <h3 className="type-heading-sm m-0" style={{ color: 'var(--color-ink)' }}>
              {title}
            </h3>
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
            className="inline-flex items-center justify-center cursor-pointer shrink-0 rounded-lg hover:bg-[var(--color-canvas)]"
            style={{
              minWidth: '36px',
              minHeight: '36px',
              border: '1px solid var(--color-hairline)',
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-ink)',
            }}
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  )

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body)
  }
  return modalContent
}
