type Props = {
  id: string
  months: number
  onChange: (months: number) => void
  max?: number
}

/**
 * The 1-60 month horizon control shared by the Savings page's projection
 * card and the Forecast what-if sandbox -- identical markup, so it lives
 * once rather than being retyped in both places.
 */
export function MonthsSlider({ id, months, onChange, max = 60 }: Props) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-sm">
        <label htmlFor={id} className="font-medium">
          Months ahead
        </label>
        <span className="tabular-nums text-muted">{months}</span>
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={max}
        value={months}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-accent"
      />
    </div>
  )
}
