import type { ReactNode } from 'react'

interface ContainerProps {
  children: ReactNode
  className?: string
}

export function Container({ children, className = '' }: ContainerProps) {
  return (
    <div
      className={`mx-auto w-full ${className}`}
      style={{
        maxWidth: 'var(--container-max-width)',
        paddingLeft: 'var(--container-padding-x)',
        paddingRight: 'var(--container-padding-x)',
      }}
    >
      {children}
    </div>
  )
}
