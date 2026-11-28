import type { SVGProps } from 'react'

/**
 * Line icons, drawn in `currentColor` so they take the text colour of
 * wherever they sit (and so every colour theme). Decorative by default:
 * give the control around one an accessible name.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function base({ size = 20, strokeWidth = 1.75, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  }
}

export const HomeIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></svg>
)
export const ReceiptIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></svg>
)
export const PieIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 3a9 9 0 1 0 9 9h-9z" /><path d="M15 3.5A9 9 0 0 1 20.5 9H15z" /></svg>
)
export const MoreIcon = ({ size = 20, ...p }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
  </svg>
)
export const PlusIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2.2, ...p })}><path d="M12 5v14M5 12h14" /></svg>
)
export const RepeatIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></svg>
)
export const VaultIcon = (p: IconProps) => (
  <svg {...base(p)}><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M7 19v2M17 19v2" /></svg>
)
export const FolderIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
)
export const TrendIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>
)
export const SwapIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 8h14l-3-3" /><path d="M20 16H6l3 3" /></svg>
)
export const SlidersIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></svg>
)
export const ChevronLeftIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2, ...p })}><path d="M15 6l-6 6 6 6" /></svg>
)
export const ChevronRightIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2, ...p })}><path d="M9 6l6 6-6 6" /></svg>
)
export const CheckIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2.2, ...p })}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)
export const CloseIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2, ...p })}><path d="M6 6l12 12M18 6 6 18" /></svg>
)
export const SearchIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2, ...p })}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
)
export const ArrowUpIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2.2, ...p })}><path d="M12 19V5M6 11l6-6 6 6" /></svg>
)
export const ArrowDownIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2.2, ...p })}><path d="M12 5v14M6 13l6 6 6-6" /></svg>
)
export const AlertIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2.2, ...p })}><path d="M12 7v6M12 16.5v.5" /></svg>
)
export const ClockIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 2, ...p })}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 2" /></svg>
)
export const TrashIcon = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
)
export const StarIcon = (p: IconProps) => (
  <svg {...base({ strokeWidth: 1.9, ...p })}><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" /></svg>
)
