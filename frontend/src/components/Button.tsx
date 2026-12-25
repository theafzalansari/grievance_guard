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
  style,
  ...props
}: ButtonProps) {
  const isPrimary = variant === 'primary'

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-5 font-medium cursor-pointer disabled:cursor-not-allowed ${
        isPrimary ? 'btn-mainline-primary' : 'btn-mainline-secondary'
      } ${className}`}
      style={{
        minHeight: 'var(--target-min-height)',
        fontSize: 'var(--text-body-sm-size)',
        letterSpacing: '-0.005em',
        opacity: disabled ? 'var(--opacity-disabled)' : 1,
        ...style,
      }}
      {...props}
    >
      {children}
    </button>
  )
}
