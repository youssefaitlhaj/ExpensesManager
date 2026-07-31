/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#12151c',
        surface: '#ffffff',
        muted: '#6b7280',

        // Brand palette, taken from the Expenger logo: deep navy tile with a
        // gold mark. Navy carries all the interactive weight because gold is
        // unusable as text on light surfaces — measured, the logo's gold is
        // only ~2.75:1 on white, far under the 4.5:1 AA floor. Gold is
        // therefore reserved for solid fills (with dark text on top) and for
        // non-text decoration, where contrast rules don't bind.
        accent: '#1b2b4d', // navy — primary buttons, links, active nav (14.01:1 on white)
        'accent-deep': '#0f1b33', // logo tile navy — dark chrome, headers
        'accent-soft': '#243b6b', // lighter navy — hover on dark surfaces

        gold: '#d4a13a', // logo gold — solid fills only, pair with ink/navy text
        'gold-bright': '#e0a93c', // gold on navy (8.09:1) — logo lockup, dark-surface accents

        good: '#12a150',
        warn: '#d98b0b',
        // Darker than `warn` — used for text on `bg-warn/15`, where the base
        // `warn` hex only reaches ~2.4:1 contrast (fails WCAG AA 4.5:1).
        'warn-text': '#92400e',
        bad: '#d4344a',
      },
      boxShadow: {
        // Navy-tinted elevation rather than neutral black, so cards and the
        // floating action button read as part of the brand.
        card: '0 1px 2px 0 rgb(15 27 51 / 0.04), 0 1px 3px 0 rgb(15 27 51 / 0.06)',
        lift: '0 4px 12px -2px rgb(15 27 51 / 0.12), 0 2px 6px -2px rgb(15 27 51 / 0.08)',
      },
    },
  },
  plugins: [],
}
