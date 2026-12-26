import type { ReactNode } from 'react'

function Icon({ children, size = 24 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export const CheckIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4.5 12.5 10 18 19.5 7" strokeWidth="3" />
  </Icon>
)
export const CrossIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M6 6l12 12M18 6 6 18" strokeWidth="3" />
  </Icon>
)
export const MissedIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="8.5" strokeDasharray="3.6 3" />
    <path d="M12 8v4.5M12 16v.01" />
  </Icon>
)
export const PauseIcon = () => (
  <Icon>
    <path d="M8 5v14M16 5v14" strokeWidth="3" />
  </Icon>
)
export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
)
export const SoundIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" />
    <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />
  </Icon>
)
export const HomeIcon = () => (
  <Icon>
    <path d="M4 11.2 12 4.5l8 6.7V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-7.8Z" />
  </Icon>
)
export const StatsIcon = () => (
  <Icon>
    <path d="M4 19.5h16" />
    <path d="M5 14.5l4.5-5 4 3.5L19 6" />
  </Icon>
)
export const SettingsIcon = () => (
  <Icon>
    <path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9" />
    <circle cx="15.2" cy="7.5" r="2.2" />
    <circle cx="8.8" cy="16.5" r="2.2" />
  </Icon>
)
export const UpIcon = () => (
  <Icon size={28}>
    <path d="M12 19V5.5M6 11.5l6-6 6 6" />
  </Icon>
)
export const DownIcon = () => (
  <Icon size={28}>
    <path d="M12 5v13.5M6 12.5l6 6 6-6" />
  </Icon>
)
export const SameIcon = () => (
  <Icon size={28}>
    <path d="M5 9h14M5 15h14" />
  </Icon>
)
