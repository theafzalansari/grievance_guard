interface BrandLogoProps {
  size?: number
  className?: string
}

/**
 * Monochrome shield logo mark that adapts to light (#09090b shield / #ffffff check)
 * and dark (#fafafa shield / #09090b check) themes via CSS variables.
 */
export function BrandLogo({ size = 26, className = '' }: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M32 5L9 14.5V30.5C9 45.2 18.8 57.1 32 60C45.2 57.1 55 45.2 55 30.5V14.5L32 5Z"
        style={{ fill: 'var(--color-ink)' }}
      />
      <path
        d="M32 5L55 14.5V30.5C55 45.2 45.2 57.1 32 60V5Z"
        style={{ fill: 'var(--color-canvas)', fillOpacity: 0.08 }}
      />
      <path
        d="M23 32.5L29.2 38.7L42 25.5"
        style={{ stroke: 'var(--color-canvas)' }}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
