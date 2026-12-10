import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type ButtonVariant = 'primary' | 'secondary'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  children: ReactNode
}

export function Button({
  variant = 'primary',
  type = 'button',
  disabled = false,
  className = '',
  children,
  ...props
}: ButtonProps) {
  const isPrimary = variant === 'primary'

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-6 font-normal transition-opacity cursor-pointer disabled:cursor-not-allowed ${className}`}
      style={{
        minHeight: 'var(--target-min-height)',
        fontSize: 'var(--text-body-md-size)',
        letterSpacing: '0px',
        backgroundColor: isPrimary ? 'var(--color-primary)' : 'transparent',
        color: isPrimary ? 'var(--color-on-primary)' : 'var(--color-primary)',
        border: isPrimary ? '1px solid var(--color-primary)' : '1px solid var(--color-accent)',
        opacity: disabled ? 'var(--opacity-disabled)' : 1,
      }}
      {...props}
    >
      {children}
    </button>
  )
}
