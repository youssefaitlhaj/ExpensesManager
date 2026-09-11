import { useTranslation } from '@/lib/i18n'

const SIZES = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
  lg: 'h-10 w-10 border-[3px]',
}

/**
 * A brand-blue ring with one quarter left open, spinning. Replaces the bare
 * word "Loading…", which the eye has to read before it means anything --
 * a turning circle is legible at a glance and in any language.
 *
 * The word survives for screen readers, where a spinning border conveys
 * nothing at all.
 */
export function Spinner({
  size = 'md',
  label,
  className = '',
}: {
  size?: keyof typeof SIZES
  label?: string
  className?: string
}) {
  const { t } = useTranslation()

  return (
    <span role="status" className={`inline-flex items-center ${className}`}>
      <span
        aria-hidden="true"
        className={`${SIZES[size]} animate-spin rounded-full border-brand-blue/25 border-t-brand-blue`}
      />
      <span className="sr-only">{label ?? t('common.loading')}</span>
    </span>
  )
}
