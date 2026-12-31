interface DashedLineProps {
  orientation?: 'horizontal' | 'vertical'
  fade?: boolean
  className?: string
}

export function DashedLine({
  orientation = 'horizontal',
  fade = true,
  className = '',
}: DashedLineProps) {
  const baseClass =
    orientation === 'horizontal'
      ? fade
        ? 'landing-dashed-h'
        : 'landing-dashed-h-full'
      : fade
        ? 'landing-dashed-v'
        : 'landing-dashed-v-full'

  return <div aria-hidden="true" className={`${baseClass} ${className}`} />
}
