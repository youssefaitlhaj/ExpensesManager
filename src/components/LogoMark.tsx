import { LoadingMark } from './Logo'

type Props = {
  /** Fully "open" (1) or at rest (0). Ignored when `progress` is supplied. */
  open?: boolean
  /** Partial state, 0–1 — lets the pull-to-refresh gesture drive it. */
  progress?: number
  /** Held at the release point: breathe, to say "let go now". */
  ready?: boolean
  /** Released — keep turning until whatever was triggered finishes. */
  spinning?: boolean
  className?: string
}

/**
 * The loading mark used as the pull-to-refresh indicator: the same ring e
 * the Spinner turns, so a refresh reads as loading like everywhere else.
 * Every state is carried by transform.
 *
 * The two looping states use CSS keyframes, which drive `transform`
 * themselves — so the gesture's inline transform steps aside while they run,
 * rather than being overwritten mid-animation. That also puts them under the
 * global `prefers-reduced-motion` block, where a JS-driven loop wouldn't be.
 */
export function LogoMark({
  open = false,
  progress,
  ready = false,
  spinning = false,
  className = '',
}: Props) {
  const gesture = progress !== undefined
  const t = gesture ? Math.min(1, Math.max(0, progress)) : open ? 1 : 0

  // A dragged mark gets a three-quarter turn, so the gesture visibly *drives*
  // it. The menu button gets a slight tilt instead: its rest state is a static
  // button face, and a button sitting at -270° would just look broken.
  const [minScale, sweep] = gesture ? [0.62, 270] : [0.74, 14]
  const scale = minScale + (1 - minScale) * t
  const rotate = (t - 1) * sweep

  const animation = spinning ? 'animate-logo-spin' : ready ? 'animate-logo-ready' : ''
  const looping = animation !== ''

  return (
    <LoadingMark
      className={`${className} ${animation}`}
      style={
        looping
          ? undefined
          : {
              transform: `scale(${scale.toFixed(3)}) rotate(${rotate.toFixed(1)}deg)`,
              // Only ease when a boolean drives it; a gesture already supplies
              // its own per-frame values and would fight a transition.
              transition: gesture ? undefined : 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
            }
      }
    />
  )
}
