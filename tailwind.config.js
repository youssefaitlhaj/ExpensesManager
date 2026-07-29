/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#12151c',
        surface: '#ffffff',
        muted: '#6b7280',
        // Darkened from the original #3b6ef6 — Lighthouse's color-contrast
        // audit flagged both white-on-accent (4.42:1) and accent-on-slate-50
        // (4.22:1) as failing the 4.5:1 AA threshold for normal text.
        accent: '#2f5ce0',
        good: '#12a150',
        warn: '#d98b0b',
        // Darker than `warn` — used for text on `bg-warn/15`, where the base
        // `warn` hex only reaches ~2.4:1 contrast (fails WCAG AA 4.5:1).
        'warn-text': '#92400e',
        bad: '#d4344a',
      },
    },
  },
  plugins: [],
}
