import type { CSSProperties, ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  className?: string
  bordered?: boolean
  surface?: 'surface' | 'canvas'
  style?: CSSProperties
}

export function Card({
  children,
  className = '',
  bordered = true,
  surface = 'surface',
  style,
}: CardProps) {
  return (
    <div
      data-card-surface={surface}
      className={`gg-card min-w-0 rounded-2xl transition-colors duration-200 ${className}`}
      style={{
        backgroundColor: 'var(--color-surface)',
        padding: 'var(--space-lg)',
        border: bordered ? '1px solid var(--color-hairline)' : '1px solid transparent',
        boxShadow: 'var(--shadow-xs)',
        ...style,
      }}
    >
      {children}
    </div>
  )
}
