export interface SectionTransitionDividerProps {
  from: 'dark' | 'light'
  to: 'dark' | 'light'
  variant?: 'steps' | 'jagged' | 'notch'
  accent?: 'green' | 'orange'
}

const SURFACE_BG = {
  dark: '#080D0A',
  light: '#F7F5EC',
} as const

/**
 * Dense architectural pixel-block section transitions inspired by the DeboisTech reference.
 * Uses crisp stepped rectangular silhouettes across the full width between dark & light sections.
 */
export function SectionTransitionDivider({
  from,
  to,
  variant = 'steps',
  accent = 'green',
}: SectionTransitionDividerProps) {
  const topColor = SURFACE_BG[from]
  const bottomColor = SURFACE_BG[to]
  const accentColor = accent === 'orange' ? '#F28C28' : '#35A85B'

  return (
    <div
      aria-hidden="true"
      data-testid={`section-divider-${variant}`}
      className="relative w-full overflow-hidden leading-none select-none"
      style={{ backgroundColor: topColor, height: '54px' }}
    >
      {variant === 'steps' && (
        <svg viewBox="0 0 1440 54" preserveAspectRatio="none" className="block h-full w-full">
          <path
            d="M0,54 L0,24 L72,24 L72,38 L108,38 L108,18 L186,18 L186,32 L240,32 L240,14 L310,14 L310,40 L345,40 L345,26 L430,26 L430,10 L495,10 L495,34 L540,34 L540,20 L660,20 L660,36 L708,36 L708,14 L780,14 L780,30 L855,30 L855,42 L900,42 L900,18 L995,18 L995,32 L1065,32 L1065,12 L1145,12 L1145,36 L1200,36 L1200,22 L1295,22 L1295,40 L1340,40 L1340,16 L1440,16 L1440,54 Z"
            fill={bottomColor}
          />
          <rect x="108" y="14" width="42" height="4" fill={accentColor} opacity="0.8" />
          <rect x="430" y="6" width="38" height="4" fill={accentColor} opacity="0.85" />
          <rect x="708" y="10" width="48" height="4" fill={accentColor} opacity="0.75" />
          <rect x="1065" y="8" width="44" height="4" fill={accentColor} opacity="0.8" />
        </svg>
      )}

      {variant === 'notch' && (
        <svg viewBox="0 0 1440 54" preserveAspectRatio="none" className="block h-full w-full">
          <path
            d="M0,54 L0,18 L90,18 L90,36 L150,36 L150,22 L230,22 L230,40 L275,40 L275,14 L385,14 L385,32 L450,32 L450,18 L520,18 L520,42 L570,42 L570,24 L675,24 L675,12 L745,12 L745,36 L810,36 L810,20 L920,20 L920,38 L985,38 L985,16 L1080,16 L1080,34 L1155,34 L1155,22 L1250,22 L1250,42 L1315,42 L1315,18 L1440,18 L1440,54 Z"
            fill={bottomColor}
          />
          <rect x="275" y="10" width="46" height="4" fill={accentColor} opacity="0.82" />
          <rect x="675" y="8" width="40" height="4" fill={accentColor} opacity="0.88" />
          <rect x="985" y="12" width="44" height="4" fill={accentColor} opacity="0.75" />
        </svg>
      )}

      {variant === 'jagged' && (
        <svg viewBox="0 0 1440 54" preserveAspectRatio="none" className="block h-full w-full">
          <path
            d="M0,54 L0,28 L65,28 L65,14 L145,14 L145,34 L215,34 L215,20 L295,20 L295,40 L360,40 L360,16 L470,16 L470,32 L545,32 L545,12 L620,12 L620,38 L690,38 L690,22 L795,22 L795,36 L865,36 L865,14 L955,14 L955,34 L1035,34 L1035,18 L1130,18 L1130,40 L1195,40 L1195,24 L1305,24 L1305,14 L1380,14 L1380,30 L1440,30 L1440,54 Z"
            fill={bottomColor}
          />
          <rect x="65" y="10" width="40" height="4" fill={accentColor} opacity="0.78" />
          <rect x="545" y="8" width="46" height="4" fill={accentColor} opacity="0.85" />
          <rect x="865" y="10" width="48" height="4" fill={accentColor} opacity="0.8" />
          <rect x="1305" y="10" width="38" height="4" fill={accentColor} opacity="0.72" />
        </svg>
      )}
    </div>
  )
}
