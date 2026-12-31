export interface AssistantMascotIconProps {
  size?: number
}

/**
 * Original GrievanceGuard circular assistant character emblem:
 * friendly civic shield-bot with glasses, headset, and green/orange accents.
 */
export function AssistantMascotIcon({ size = 40 }: AssistantMascotIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Headset band */}
      <path
        d="M14 31C14 20.5 22.1 12 32 12C41.9 12 50 20.5 50 31"
        stroke="#080D0A"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Left & Right earcups */}
      <rect x="9" y="26" width="8" height="14" rx="4" fill="#123D2B" stroke="#080D0A" strokeWidth="2" />
      <rect x="47" y="26" width="8" height="14" rx="4" fill="#123D2B" stroke="#080D0A" strokeWidth="2" />
      <circle cx="51" cy="33" r="1.8" fill="#35A85B" />

      {/* Friendly rounded shield-head */}
      <path
        d="M16 25C16 18.4 22.8 15 32 15C41.2 15 48 18.4 48 25V35C48 44.5 40.8 51.2 32 53.5C23.2 51.2 16 44.5 16 35V25Z"
        fill="url(#ggMascotGrad)"
        stroke="#123D2B"
        strokeWidth="2.2"
      />

      {/* Glasses */}
      <rect x="19.5" y="24.5" width="10.5" height="9" rx="3.5" fill="#FFFFFF" stroke="#080D0A" strokeWidth="2.2" />
      <rect x="34" y="24.5" width="10.5" height="9" rx="3.5" fill="#FFFFFF" stroke="#080D0A" strokeWidth="2.2" />
      <path d="M30 28.5H34" stroke="#080D0A" strokeWidth="2.2" strokeLinecap="round" />

      {/* Eyes */}
      <circle cx="24.8" cy="29" r="2.3" fill="#080D0A" />
      <circle cx="39.2" cy="29" r="2.3" fill="#080D0A" />
      <circle cx="25.5" cy="28.2" r="0.8" fill="#FFFFFF" />
      <circle cx="39.9" cy="28.2" r="0.8" fill="#FFFFFF" />

      {/* Warm smile */}
      <path
        d="M26.5 39.5C28.2 42.2 35.8 42.2 37.5 39.5"
        stroke="#080D0A"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="22.5" cy="37" r="2" fill="#F28C28" opacity="0.7" />
      <circle cx="41.5" cy="37" r="2" fill="#F28C28" opacity="0.7" />

      {/* Headset mic boom */}
      <path
        d="M49 38C48.5 43.5 43.5 46.5 36.5 46.5"
        stroke="#080D0A"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="35.5" cy="46.5" r="2.2" fill="#080D0A" />

      <defs>
        <linearGradient id="ggMascotGrad" x1="32" y1="15" x2="32" y2="53.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6EE787" />
          <stop offset="1" stopColor="#35A85B" />
        </linearGradient>
      </defs>
    </svg>
  )
}
