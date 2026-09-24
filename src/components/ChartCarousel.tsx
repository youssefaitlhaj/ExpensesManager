import { Children, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { useTranslation } from '@/lib/i18n'

/** How far a finger has to travel before a release counts as a swipe. */
const SWIPE_THRESHOLD_PX = 50

type Props = {
  /** One chart card per slide. */
  children: ReactNode
  /** Names the carousel for screen readers. */
  label: string
}

/**
 * Side by side from `md` up; below it, where two charts would each be too
 * narrow to read, one at a time -- swiped or stepped with the ‹ › buttons.
 * It wraps around both ways, so "next" from the last chart is the first.
 */
export function ChartCarousel({ children, label }: Props) {
  const { t } = useTranslation()
  const slides = Children.toArray(children)
  const count = slides.length

  const [index, setIndex] = useState(0)
  // Which way the incoming chart slides in from; null before the first move,
  // so the page's own entrance animation isn't doubled up.
  const [direction, setDirection] = useState<'next' | 'prev' | null>(null)
  // Bumped on every move so the incoming slide remounts and replays both its
  // slide-in and its chart's own draw animation.
  const [turn, setTurn] = useState(0)
  const [dragX, setDragX] = useState(0)
  const touch = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null)

  const go = (step: 1 | -1) => {
    setIndex((i) => (i + step + count) % count)
    setDirection(step === 1 ? 'next' : 'prev')
    setTurn((n) => n + 1)
  }

  const onTouchStart = (e: TouchEvent) => {
    const { clientX, clientY } = e.touches[0]
    touch.current = { x: clientX, y: clientY, horizontal: null }
  }

  const onTouchMove = (e: TouchEvent) => {
    const start = touch.current
    if (!start) return
    const dx = e.touches[0].clientX - start.x
    const dy = e.touches[0].clientY - start.y
    // Decide once, on the first real movement, whether this gesture is a
    // swipe or a page scroll -- then stick with it, so a scroll that drifts
    // sideways doesn't start dragging the chart.
    if (start.horizontal === null && Math.abs(dx) + Math.abs(dy) > 8) {
      start.horizontal = Math.abs(dx) > Math.abs(dy)
    }
    if (start.horizontal) setDragX(dx)
  }

  const onTouchEnd = () => {
    const start = touch.current
    touch.current = null
    if (start?.horizontal && Math.abs(dragX) > SWIPE_THRESHOLD_PX) go(dragX < 0 ? 1 : -1)
    setDragX(0)
  }

  if (count === 0) return null

  const slideIn =
    direction === 'next' ? 'animate-slide-in-right' : direction === 'prev' ? 'animate-slide-in-left' : ''

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      className="relative flex flex-col gap-3"
    >
      <div
        className="grid touch-pan-y gap-4 md:grid-cols-2"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        // On the track, not the slide: the slide's slide-in animation holds
        // its transform once it ends, and an animation outranks inline styles.
        style={dragX !== 0 ? { transform: `translateX(${dragX}px)` } : undefined}
      >
        {slides.map((slide, i) => {
          const active = i === index
          return (
            <div
              key={active ? `active-${turn}` : i}
              role="group"
              aria-roledescription="slide"
              aria-label={t('charts.slideOf', { index: i + 1, count })}
              // Only the active slide shows on a phone; every slide shows from
              // md up. Cards stretch so the pair lines up at the bottom.
              className={`[&>*]:h-full md:block ${active ? `${slideIn} md:animate-none` : 'hidden'}`}
            >
              {slide}
            </div>
          )
        })}
      </div>

      {count > 1 && (
        <>
          {/* Centered on the card's edges: half over the page gutter, half
              over the card's own padding, so they never cover the chart. */}
          <button
            type="button"
            aria-label={t('charts.previousChart')}
            onClick={() => go(-1)}
            className="absolute -left-4 top-[10.25rem] z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-lg leading-none text-muted shadow-card transition hover:bg-slate-50 active:scale-95 md:hidden"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label={t('charts.nextChart')}
            onClick={() => go(1)}
            className="absolute -right-4 top-[10.25rem] z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-lg leading-none text-muted shadow-card transition hover:bg-slate-50 active:scale-95 md:hidden"
          >
            ›
          </button>

          <div className="flex justify-center gap-1.5 md:hidden" aria-hidden="true">
            {slides.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === index ? 'w-4 bg-accent' : 'w-1.5 bg-slate-300'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
