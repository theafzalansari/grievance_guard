export interface SectionTransitionDividerProps {
  from?: 'dark' | 'light'
  to?: 'dark' | 'light'
  variant?: 'steps' | 'jagged' | 'notch'
  accent?: 'green' | 'orange'
}

export function SectionTransitionDivider({ variant = 'steps' }: SectionTransitionDividerProps) {
  return (
    <div aria-hidden="true" data-testid={`section-divider-${variant}`} className="civic-divider">
      <svg width="52" height="18" viewBox="0 0 52 18" fill="none" stroke="currentColor">
        <path d="M3 9h8l4-4 4 4-4 4-4-4m30 0h8m-16 0 4-4 4 4-4 4zM19 9l7-7 7 7-7 7z" />
        <circle cx="26" cy="9" r="2" fill="currentColor" />
      </svg>
    </div>
  )
}
