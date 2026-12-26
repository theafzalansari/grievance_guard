export interface SectionTransitionDividerProps {
  accent?: 'green' | 'orange'
}

const BLOCK_PATTERN = [
  'subtle',
  'active',
  'subtle',
  'none',
  'active',
  'orange',
  'subtle',
  'none',
  'active',
  'subtle',
  'active',
  'subtle',
] as const

/**
 * Lightweight geometric/pixel block transition strip between homepage sections.
 */
export function SectionTransitionDivider({ accent = 'green' }: SectionTransitionDividerProps) {
  return (
    <div aria-hidden="true" className="landing-container py-3">
      <div className="gg-pixel-divider">
        {BLOCK_PATTERN.map((kind, idx) => {
          let bg = 'transparent'
          if (kind === 'subtle') bg = 'var(--color-hairline)'
          if (kind === 'active') bg = accent === 'orange' ? 'var(--color-orange-soft)' : 'var(--color-primary-soft)'
          if (kind === 'orange') bg = 'var(--color-orange)'

          return (
            <span
              key={idx}
              className="gg-pixel-block"
              style={{
                backgroundColor: bg,
                opacity: kind === 'none' ? 0 : kind === 'orange' ? 0.55 : 0.75,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
