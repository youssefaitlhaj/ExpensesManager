const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // Inter Variable, self-hosted via @fontsource-variable (bundled into
        // dist, so it works offline in the installed PWA). Chosen mainly for
        // its properly drawn tabular figures — this app sets `tabular-nums`
        // in 14 places for money columns, and system fonts synthesize those.
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },

      // Display tiers get negative tracking; large type set at default
      // spacing reads loose and amateurish.
      fontSize: {
        '2xl': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.015em' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem', letterSpacing: '-0.02em' }],
        '4xl': ['2.25rem', { lineHeight: '2.5rem', letterSpacing: '-0.025em' }],
        '5xl': ['3rem', { lineHeight: '1', letterSpacing: '-0.03em' }],
      },

      // Every colour is a theme token: a CSS variable holding RGB channels,
      // set per colour theme and light/dark in index.css (src/lib/theme.tsx
      // picks which). Channels rather than hex so opacity modifiers like
      // `bg-bad/10` keep working. No component uses a fixed colour, so every
      // theme restyles the whole app.
      colors: {
        canvas: token('canvas'), // page background, tinted per theme
        surface: token('surface'), // cards, sheets, bars
        'surface-2': token('surface-2'), // subtle fills: tracks, segmented controls, hovers
        line: token('line'), // borders and dividers
        'line-strong': token('line-strong'), // input borders
        ink: token('ink'), // body text
        muted: token('muted'), // secondary text (4.5:1 on surface and canvas)
        accent: token('accent'), // primary fills: buttons, the add button
        'accent-deep': token('accent-deep'), // hover on primary fills
        'accent-ink': token('accent-ink'), // the accent as text, links, active nav
        'on-accent': token('on-accent'), // text on primary fills
        'accent-soft': token('accent-soft'), // tinted fill behind active nav and selections
        highlight: token('highlight'), // the theme's second colour: savings, fun money
        steel: token('steel'), // quiet data colour: projections, past bars
        good: token('good'),
        warn: token('warn'), // fills
        'warn-text': token('warn-text'), // warning as text
        bad: token('bad'),
      },

      boxShadow: {
        card: '0 1px 2px 0 rgb(0 0 0 / 0.04)',
        'card-hover': '0 4px 10px -2px rgb(0 0 0 / 0.10), 0 2px 6px -2px rgb(0 0 0 / 0.06)',
        lift: '0 4px 12px -2px rgb(0 0 0 / 0.14), 0 2px 6px -2px rgb(0 0 0 / 0.08)',
        overlay: '0 20px 40px -12px rgb(0 0 0 / 0.32), 0 8px 16px -8px rgb(0 0 0 / 0.18)',
      },

      transitionTimingFunction: {
        // Decelerating curve — UI motion should arrive quickly then settle,
        // never move linearly.
        out: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },

      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-out': { from: { opacity: '1' }, to: { opacity: '0' } },
        // Mobile sheets rise from the bottom edge.
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(100%)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-down': {
          from: { opacity: '1', transform: 'translateY(0)' },
          to: { opacity: '0', transform: 'translateY(100%)' },
        },
        // Desktop dialogs scale in place.
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        'scale-out': {
          from: { opacity: '1', transform: 'scale(1)' },
          to: { opacity: '0', transform: 'scale(0.96)' },
        },
        // A chart carousel's incoming slide, from the side it was swiped from.
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(40%)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'slide-in-left': {
          from: { opacity: '0', transform: 'translateX(-40%)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        // Content settling into place on load.
        'rise-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        // The pull-to-refresh logo, once the release has fired: it keeps
        // turning until the page swaps out from under it.
        'logo-spin': {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
        // Held at the threshold — a breath that says "let go now".
        'logo-ready': {
          '0%, 100%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.12)' },
        },
      },

      animation: {
        'fade-in': 'fade-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'fade-out': 'fade-out 150ms ease-in both',
        'slide-up': 'slide-up 260ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-down': 'slide-down 200ms ease-in both',
        'scale-in': 'scale-in 200ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'scale-out': 'scale-out 150ms ease-in both',
        'slide-in-right': 'slide-in-right 280ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-in-left': 'slide-in-left 280ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'rise-in': 'rise-in 320ms cubic-bezier(0.16, 1, 0.3, 1) both',
        shimmer: 'shimmer 1.6s infinite',
        'logo-spin': 'logo-spin 700ms linear infinite',
        'logo-ready': 'logo-ready 900ms ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
