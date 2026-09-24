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

      colors: {
        ink: '#12151c',
        surface: '#ffffff',
        muted: '#6b7280',

        // Sampled from the Expenger logo (3D wallet: navy body, steel-blue
        // facets, gold compartment), then contrast-verified by computation.
        // These reuse the existing token NAMES so the whole app inherits the
        // corrected palette without a rename sweep.
        accent: '#1e3a5f', // primary — buttons, links, active (11.5:1 on white, both directions)
        'accent-deep': '#0d1b2e', // chrome — sidebar, app bar (17.3:1 w/ white)
        'accent-soft': '#2d5a8a', // hover on dark surfaces (7.1:1)
        'brand-blue': '#3d7ab5', // bright facet — focus rings, chart accents (4.5:1)

        // The previous gold (#d4a13a) measured 2.75:1 on white, so it could
        // only ever be a fill. The logo's softer gold clears 9.6:1 against
        // ink, which makes gold usable as a real UI color.
        gold: '#d8b878', // fills, active nav (9.6:1 w/ ink text)
        'gold-bright': '#e2c88f', // hover on gold fills (11.2:1 w/ ink)
        'gold-deep': '#b8934e', // gold AS TEXT on navy chrome (6.0:1 on accent-deep)

        good: '#12a150',
        warn: '#d98b0b',
        // Darker than `warn` — used for text on `bg-warn/15`, where the base
        // `warn` hex only reaches ~2.4:1 contrast (fails WCAG AA 4.5:1).
        'warn-text': '#92400e',
        bad: '#d4344a',
      },

      boxShadow: {
        // Navy-tinted rather than neutral black, so elevation reads as part
        // of the brand.
        card: '0 1px 2px 0 rgb(13 27 46 / 0.04), 0 1px 3px 0 rgb(13 27 46 / 0.06)',
        'card-hover': '0 4px 10px -2px rgb(13 27 46 / 0.10), 0 2px 6px -2px rgb(13 27 46 / 0.06)',
        lift: '0 4px 12px -2px rgb(13 27 46 / 0.12), 0 2px 6px -2px rgb(13 27 46 / 0.08)',
        overlay: '0 20px 40px -12px rgb(13 27 46 / 0.28), 0 8px 16px -8px rgb(13 27 46 / 0.16)',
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
