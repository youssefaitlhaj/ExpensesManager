import { Card, CardTitle } from '@/components/Card'
import { Segmented } from '@/components/Segmented'
import { CheckIcon } from '@/components/icons'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { PALETTES, useTheme, type Appearance, type Palette } from '@/lib/theme'

// The three colours each theme is recognised by: brand, accent, quiet data.
const SWATCHES: Record<Palette, { light: string[]; dark: string[] }> = {
  evergreen: { light: ['#1F5C45', '#D9A441', '#9CC5B2'], dark: ['#2C7A5B', '#E2B65C', '#4F8A72'] },
  navy: { light: ['#1E3A5F', '#C9A15A', '#8FB0D3'], dark: ['#2F6AA3', '#D8B878', '#5F86B3'] },
  graphite: { light: ['#18181B', '#4F46E5', '#B4B4BC'], dark: ['#ECECEF', '#818CF8', '#52525B'] },
  ledger: { light: ['#0F4C5C', '#C9853A', '#9DC0C8'], dark: ['#2A7486', '#D9A066', '#4C7A86'] },
}

/** Light/dark and the colour theme. Both are this device's, not the household's. */
export function AppearanceCard() {
  const { t } = useTranslation()
  const { palette, appearance, mode, setPalette, setAppearance } = useTheme()

  return (
    <Card stagger={2}>
      <CardTitle>{t('appearance.title')}</CardTitle>
      <Segmented<Appearance>
        label={t('appearance.mode')}
        value={appearance}
        onChange={setAppearance}
        options={[
          { value: 'system', label: t('appearance.system') },
          { value: 'light', label: t('appearance.light') },
          { value: 'dark', label: t('appearance.dark') },
        ]}
      />
      <p className="text-xs text-muted">
        {appearance === 'system'
          ? t('appearance.systemHint', { mode: t(`appearance.${mode}`) })
          : t('appearance.fixedHint', { mode: t(`appearance.${appearance}`) })}
      </p>

      <h3 className="mt-2 text-sm font-semibold">{t('appearance.colorTheme')}</h3>
      <div role="radiogroup" aria-label={t('appearance.colorTheme')} className="-mx-[18px] divide-y divide-line border-y border-line">
        {PALETTES.map((p) => {
          const on = p === palette
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPalette(p)}
              className="flex min-h-[58px] w-full items-center gap-3 px-[18px] py-3 text-left transition hover:bg-surface-2"
            >
              <span className="flex gap-1" aria-hidden="true">
                {SWATCHES[p][mode].map((c) => (
                  <span key={c} className="h-[22px] w-[22px] rounded-[7px] ring-1 ring-inset ring-black/10" style={{ backgroundColor: c }} />
                ))}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] font-medium">{t(`appearance.palette.${p}` as TranslationKey)}</span>
                <span className="truncate text-[13px] text-muted">{t(`appearance.palette.${p}Hint` as TranslationKey)}</span>
              </span>
              {on && <CheckIcon size={20} className="shrink-0 text-accent-ink" />}
            </button>
          )
        })}
      </div>
      <p className="text-[13px] text-muted">{t('appearance.iconHint')}</p>
    </Card>
  )
}
