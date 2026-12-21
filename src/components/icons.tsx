import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

export const SoundOnIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" stroke="none" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
  </svg>
)

export const SoundOffIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" stroke="none" />
    <path d="m22 9-6 6M16 9l6 6" />
  </svg>
)

export const MusicIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" fill="currentColor" />
    <circle cx="18" cy="16" r="3" fill="currentColor" />
  </svg>
)

export const SettingsIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
)

export const HistoryIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M3 3v5h5" />
    <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
    <path d="M12 7v5l4 2" />
  </svg>
)

export const PlusIcon = (p: IconProps) => (
  <svg {...base} strokeWidth={3} {...p}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export const MinusIcon = (p: IconProps) => (
  <svg {...base} strokeWidth={3} {...p}>
    <path d="M5 12h14" />
  </svg>
)

export const CloseIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

export const TrophyIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
    <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
  </svg>
)

export const CoinIcon = (p: IconProps) => (
  <svg width={26} height={26} viewBox="0 0 24 24" aria-hidden {...p}>
    <defs>
      <linearGradient id="coin-g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffe680" />
        <stop offset="1" stopColor="#f0a000" />
      </linearGradient>
    </defs>
    <ellipse cx="12" cy="16" rx="8" ry="3.2" fill="#b86e00" />
    <ellipse cx="12" cy="14" rx="8" ry="3.2" fill="url(#coin-g)" />
    <ellipse cx="12" cy="10" rx="8" ry="3.2" fill="#c98200" />
    <ellipse cx="12" cy="8.5" rx="8" ry="3.2" fill="url(#coin-g)" stroke="#a86400" strokeWidth=".6" />
  </svg>
)

export const BallIcon = (p: IconProps) => (
  <svg viewBox="0 0 64 64" aria-hidden {...p}>
    <circle cx="32" cy="32" r="29" fill="#fff" stroke="#0b0f1a" strokeWidth="3" />
    <path d="M32 19l11 8-4 13H25l-4-13z" fill="#0b0f1a" />
    <path d="M32 3.5v15.5M43 27l14-5M39 40l8 13M25 40l-8 13M21 27 7 22" stroke="#0b0f1a" strokeWidth="3" />
    <path d="M56 21l4 10-3 9M8 21l-4 10 3 9M24 59l8 2 8-2M23 5l9-2 9 2" fill="#0b0f1a" stroke="#0b0f1a" strokeWidth="2" />
  </svg>
)
